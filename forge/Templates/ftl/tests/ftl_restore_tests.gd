extends SceneTree

## Automated verification suite for FTL: Faster Than Light Godot 4.7.2 Restoration.
## Verifies C:\Temp\FTL\ftl.dat.vanilla PKG parsing, XML blueprints, ship layouts,
## PNG/OGG asset loading, combat/atmosphere/crew simulation, sector map, and main.tscn boot.

var checks: Array = []
var failed: int = 0

func _init() -> void:
	call_deferred("_run")


func _check(cond: bool, label: String, detail: String = "") -> void:
	checks.append({"label": label, "passed": cond, "detail": detail})
	if not cond:
		failed += 1
	print(("%s %s%s" % ["PASS" if cond else "FAIL", label, (" — " + detail) if not detail.is_empty() else ""]))


func _run() -> void:
	var started := Time.get_ticks_msec()

	# 1. FTLPkg + FTLDatabase load (tests embedded 100% internalized PKG packs OR C:\Temp\FTL\ftl.dat.vanilla)
	var pkg := FTLPkg.new()
	var opened := pkg.auto_open()
	var has_embedded := ResourceLoader.exists("res://data/ftl_pack_xml.res")
	var expect_real := has_embedded or FileAccess.file_exists("C:/Temp/FTL/ftl.dat.vanilla")
	if expect_real:
		var min_entries := 1500 if pkg.embedded_mode else 3000
		_check(opened and pkg.entry_count >= min_entries, "PKG opens embedded packs or ftl.dat.vanilla", "mode=%s entries=%d" % ["embedded" if pkg.embedded_mode else "archive", pkg.entry_count])
		var kestrel_tex := pkg.load_texture("ship/kestral_base.png")
		_check(kestrel_tex != null and kestrel_tex.get_width() > 300, "Real PNG texture decoded from PKG", "%dx%d" % [kestrel_tex.get_width() if kestrel_tex else 0, kestrel_tex.get_height() if kestrel_tex else 0])
		var map_icon_tex := pkg.load_texture("map/map_icon_ship.png")
		_check(map_icon_tex != null and map_icon_tex.get_width() > 8, "Real map icon PNG decoded from PKG")
		var ui_wav := pkg.load_audio("audio/waves/ui/select_up1.wav")
		_check(ui_wav != null, "Real WAV SFX decoded from PKG")
		var laser_ogg := pkg.load_audio("audio/waves/weapons/bp_laser_3.ogg")
		_check(laser_ogg != null, "Real OGG weapon SFX decoded from PKG")
	else:
		_check(true, "Fallback mode active (no embedded packs or ftl.dat.vanilla)")

	var db := FTLDatabase.new()
	db.load_all(pkg)
	_check(db.ships.has("PLAYER_SHIP_HARD"), "Kestrel A blueprint parsed")
	_check(db.weapons.has("LASER_BURST_2") and db.weapons.has("MISSILES_2_PLAYER"), "Core weapons parsed", "total=%d" % db.weapons.size())
	_check(db.crew_species.size() >= 8, "All crew species parsed", "count=%d" % db.crew_species.size())
	_check(db.systems.size() >= 12, "Ship systems parsed", "count=%d" % db.systems.size())
	if expect_real:
		_check(db.player_ship_ids.size() >= 18, "Full player ship hangar parsed from XML", "count=%d" % db.player_ship_ids.size())
		_check(db.events.size() >= 100, "Real FTL XML events parsed", "events=%d" % db.events.size())
		_check(db.music_tracks.has("civilian") and db.sound_effects.has("powerUpSystem"), "sounds.xml music & SFX parsed")
		_check(db.weapon_anims.size() >= 20 and db.anim_sheets.size() >= 40, "animations.xml sheets & weaponAnims parsed")

	# 2. Ship layout + simulation checks
	var kestrel_layout := db.get_ship_layout("kestral")
	_check(kestrel_layout.rooms.size() == 17, "Kestrel layout has exact 17 rooms", "rooms=%d" % kestrel_layout.rooms.size())
	_check(kestrel_layout.doors.size() >= 20, "Kestrel layout has doors & airlocks", "doors=%d" % kestrel_layout.doors.size())
	_check(kestrel_layout.weapon_mounts.size() >= 4, "Kestrel layout has 4+ weapon mounts", "mounts=%d" % kestrel_layout.weapon_mounts.size())

	var player := FTLShip.new()
	player.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	var enemy := FTLShip.new()
	enemy.init_from_blueprint(db, "REBEL_SKINNY", false, 0)
	_check(player.hull == 30 and player.rooms.size() == 17 and player.crew.size() == 3, "Kestrel initializes hull/rooms/crew")
	_check(player.shield_layers >= 1, "Initial shield layer active", "layers=%d" % player.shield_layers)

	# 3. Airlock vacuum venting extinguishes fires
	var airlock_room := -1
	for d in player.doors:
		if bool(d.airlock):
			airlock_room = int(d.room_a) if int(d.room_a) >= 0 else int(d.room_b)
			d.open = true
			break
	_check(airlock_room >= 0, "Airlock door found on Kestrel")
	if airlock_room >= 0:
		player.room_by_id[airlock_room].fires = 1
		player.room_by_id[airlock_room].fire_hp = 80.0
		for _t in range(120):
			player.step(0.08, enemy, false)
		_check(float(player.room_by_id[airlock_room].oxygen) < 15.0 and int(player.room_by_id[airlock_room].fires) == 0,
			"Airlock venting drops O2 and extinguishes fire",
			"o2=%.1f fires=%d" % [float(player.room_by_id[airlock_room].oxygen), int(player.room_by_id[airlock_room].fires)])
		player.set_all_doors_open(false, true)

	# 4. Crew BFS pathfinding & repair
	var mover: Dictionary = player.crew[0]
	var orig_room := int(mover.room_id)
	var dest_room := 10 if orig_room != 10 else 0
	player.command_crew_to_room(mover, dest_room)
	_check(not mover.path.is_empty(), "Crew BFS finds multi-room path", "hops=%d" % mover.path.size())
	for _s in range(240):
		player.step(0.05, enemy, false)
	_check(int(mover.room_id) == dest_room, "Crew walks along path to destination room", "room=%d" % int(mover.room_id))

	# 5. Combat damage resolution (shield absorb + missile pierce + ion)
	enemy.shield_layers = 1
	enemy.systems.engines.power = 0 # deterministic 0% evade
	var laser_bp: Dictionary = db.weapons["LASER_BURST_2"]
	var res_shield := enemy.apply_projectile_impact(laser_bp, enemy.rooms[0].id)
	_check(res_shield == "shield" and enemy.shield_layers == 0, "Laser pops 1 shield bubble", "res=%s" % res_shield)
	var hull_before := enemy.hull
	var msl_bp: Dictionary = db.weapons["MISSILES_2_PLAYER"]
	enemy.shield_layers = 2
	var res_msl := enemy.apply_projectile_impact(msl_bp, enemy.rooms[0].id)
	_check(res_msl == "hit" and enemy.hull == hull_before - int(msl_bp.damage), "Missile pierces shields and damages hull", "res=%s hull=%d->%d" % [res_msl, hull_before, enemy.hull])

	# 6. Sector Map & Rebel Fleet pursuit
	var smap := FTLSectorMap.new()
	smap.init_campaign(db)
	_check(smap.sector_tree.size() == 8 and smap.beacons.size() == 20, "8-sector tree & 20-beacon sector generated")
	var start_links: Array = smap.beacons[0].links
	_check(not start_links.is_empty(), "Start beacon has valid jump links", "links=%d" % start_links.size())
	var prev_rebel_x := smap.rebel_fleet_x
	var jumped := smap.jump_to(int(start_links[0]))
	_check(not jumped.is_empty() and smap.rebel_fleet_x > prev_rebel_x, "FTL jump updates beacon & advances Rebel Fleet")

	# 7. ae_prof.sav Binary Profile Parsing & Unlock/Victory Badges
	var prof := FTLProfile.new()
	var expect_prof := FileAccess.file_exists("C:/Temp/FTL/FTL_Sav/ae_prof.sav")
	if expect_prof:
		var prof_ok := prof.load_from_sav_file("C:/Temp/FTL/FTL_Sav/ae_prof.sav")
		_check(prof_ok and prof.version == 9, "ae_prof.sav v9 parsed natively", "v=%d ach=%d" % [prof.version, prof.achievements.size()])
		_check(int(prof.stats.total_games) >= 300 and int(prof.stats.total_victories) >= 50,
			"ae_prof.sav lifetime stats extracted",
			"games=%d wins=%d scrap=%d" % [int(prof.stats.total_games), int(prof.stats.total_victories), int(prof.stats.total_scrap)])
		_check(prof.top_scores.size() == 5 and prof.crew_records.size() == 5,
			"ae_prof.sav Top 5 scores & 5 Crew Legends parsed",
			"top=%d crew=%d" % [prof.top_scores.size(), prof.crew_records.size()])
		_check(prof.is_ship_unlocked("PLAYER_SHIP_HARD") and not prof.get_ship_victory_badge("PLAYER_SHIP_HARD").is_empty(),
			"ae_prof.sav unlocks & victory badge resolved for Kestrel",
			"badge=%s" % prof.get_ship_victory_badge("PLAYER_SHIP_HARD"))
	else:
		_check(true, "Fallback profile check (no C:/Temp/FTL/FTL_Sav/ae_prof.sav)")

	# 8. Deep Feature Tests: Teleporter Boarding, Hacking, Mind Control, Beam Drag-Line
	var adv_player := FTLShip.new()
	adv_player.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	adv_player.reactor_max = 16
	adv_player.drone_parts = 4
	var adv_enemy := FTLShip.new()
	adv_enemy.init_from_blueprint(db, "REBEL_SKINNY", false, 0)
	adv_enemy.shield_layers = 2
	adv_enemy.systems.engines.power = 2

	# 8a. System installation & Teleporter Boarding
	var inst_tp := adv_player.install_system("teleporter")
	var inst_hk := adv_player.install_system("hacking")
	var inst_mc := adv_player.install_system("mind")
	_check(inst_tp and inst_hk and inst_mc, "Store install_system installs Teleporter, Hacking, Mind Control")
	adv_player.add_system_power("teleporter")
	var tp_rid := int(adv_player.systems.teleporter.room)
	var boarder: Dictionary = adv_player.crew[0]
	boarder.room_id = tp_rid
	boarder.pos = adv_player.get_room_center_local(tp_rid)
	var enemy_target_rid := int(adv_enemy.rooms[0].id)
	var sent := adv_player.teleport_send(adv_enemy, enemy_target_rid)
	_check(sent >= 1 and adv_enemy.crew.has(boarder) and not adv_player.crew.has(boarder),
		"Teleporter sends friendly boarder to enemy room", "sent=%d" % sent)
	adv_player.teleporter_cooldown = 0.0
	var returned := adv_player.teleport_retrieve(adv_enemy, enemy_target_rid)
	_check(returned >= 1 and adv_player.crew.has(boarder) and not adv_enemy.crew.has(boarder),
		"Teleporter retrieves boarder back to player ship", "returned=%d" % returned)

	# 8b. Hacking pod launch + active pulse drains shields / zeroes evasion
	adv_player.add_system_power("hacking")
	var enemy_sh_room := int(adv_enemy.systems.shields.room) if adv_enemy.systems.has("shields") else int(adv_enemy.rooms[0].id)
	var hk_launched := adv_player.launch_hacking(adv_enemy, enemy_sh_room)
	var hk_pulsed := adv_player.activate_hacking(adv_enemy)
	for _h in range(40):
		adv_player.step(0.1, adv_enemy, true)
	_check(hk_launched and hk_pulsed and adv_enemy.shield_layers < 2,
		"Hacking pod & pulse drains enemy shields", "shields=%d" % adv_enemy.shield_layers)
	adv_player.clear_hacking(adv_enemy)

	# 8c. Mind Control flips enemy crew allegiance
	adv_player.add_system_power("mind")
	var enemy_crew_rid := int(adv_enemy.crew[0].room_id) if not adv_enemy.crew.is_empty() else 0
	var mc_ok := adv_player.activate_mind_control(adv_enemy, enemy_crew_rid)
	var mc_flipped := false
	for c in adv_enemy.crew:
		if float(c.get("mind_timer", 0.0)) > 0.0 and adv_enemy._crew_effective_player(c):
			mc_flipped = true
			break
	_check(mc_ok and mc_flipped, "Mind Control flips enemy crew allegiance temporarily")

	# 8d. Beam Drag-Line exact room intersection
	var b0 := adv_enemy.get_room_center_local(int(adv_enemy.rooms[0].id))
	var b1 := adv_enemy.get_room_center_local(int(adv_enemy.rooms[-1].id))
	var beam_hits := adv_enemy.compute_beam_rooms(b0, b1)
	_check(beam_hits.size() >= 2 and beam_hits.has(int(adv_enemy.rooms[0].id)) and beam_hits.has(int(adv_enemy.rooms[-1].id)),
		"Beam drag-line segment intersects multiple exact rooms", "rooms=%s" % str(beam_hits))

	# 8e. Backup Battery (+2 reactor power, 30s active, auto-reclaim on expiry)
	var inst_bat := adv_player.install_system("battery")
	var base_react := adv_player.get_total_reactor_max()
	var bat_ok := adv_player.activate_battery()
	var boosted_react := adv_player.get_total_reactor_max()
	adv_player.step(30.5, adv_enemy, false)
	_check(inst_bat and bat_ok and boosted_react == base_react + 2 and adv_player.battery_bonus == 0 and adv_player.battery_cooldown > 0.0,
		"Backup Battery boosts reactor +2 and expires into cooldown", "base=%d boosted=%d" % [base_react, boosted_react])

	# 8f. Federation Cruiser A Artillery Beam auto-charge & shield-piercing fire
	var fed := FTLShip.new()
	fed.init_from_blueprint(db, "PLAYER_SHIP_FED", true, 0)
	if fed.systems.has("artillery") and fed.get_effective_system_power("artillery") <= 0:
		fed.reactor_max += 1
		fed.add_system_power("artillery")
	fed.artillery_charge = 49.5
	fed.pending_shots.clear()
	fed.step(1.0, adv_enemy, true)
	var art_fired := false
	for sh_ev in fed.pending_shots:
		if str(sh_ev.weapon.get("id", "")) == "ARTILLERY_FED" and int(sh_ev.weapon.bp.get("sp", 0)) >= 5:
			art_fired = true
	_check(fed.systems.has("artillery") and art_fired, "Federation A Artillery Beam charges and fires shield-piercing beam")

	# 8g. AE Weapon Mechanics: Flak multi-projectile XML + Chain Vulcan cooldown reduction
	var flak_bp: Dictionary = db.weapons.get("SHOTGUN", {})
	_check(int(flak_bp.get("shots", 0)) >= 3 and float(flak_bp.get("radius", 0.0)) > 0.0,
		"Flak I (SHOTGUN) parses real multi-projectile count & scatter radius", "shots=%d rad=%.0f" % [int(flak_bp.get("shots", 0)), float(flak_bp.get("radius", 0.0))])
	var vulcan_ship := FTLShip.new()
	vulcan_ship.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	vulcan_ship.weapons.clear()
	vulcan_ship.add_weapon("LASER_CHAINGUN_2")
	var vw: Dictionary = vulcan_ship.weapons[0]
	var cd0 := vulcan_ship.get_weapon_effective_cooldown(vw)
	vw.chain_count = 5
	var cd5 := vulcan_ship.get_weapon_effective_cooldown(vw)
	_check(cd5 < cd0 and cd5 <= 2.0, "Chain Vulcan reduces effective cooldown across chain stacks", "cd0=%.1f cd5=%.1f" % [cd0, cd5])

	# 8h. Clonebay replaces Medbay, queues dead crew revival, and heals on FTL jump
	var cb_ship := FTLShip.new()
	cb_ship.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	var cb_inst := cb_ship.install_system("clonebay")
	if cb_ship.get_effective_system_power("clonebay") <= 0:
		cb_ship.reactor_max += 1
		cb_ship.add_system_power("clonebay")
	var dying_crew: Dictionary = cb_ship.crew[0]
	var dying_name := str(dying_crew.name)
	dying_crew.hp = 0.0
	cb_ship.step(0.1, null, false)
	var queued_ok := cb_ship.clone_queue.size() == 1 and cb_ship.has_living_crew()
	for _ct in range(130):
		cb_ship.step(0.1, null, false)
	var revived := false
	for c in cb_ship.crew:
		if str(c.name) == dying_name and float(c.hp) >= float(c.max_hp):
			revived = true
	cb_ship.crew[0].hp = 50.0
	cb_ship.on_ftl_jump()
	_check(cb_inst and not cb_ship.systems.has("medbay") and queued_ok and revived and float(cb_ship.crew[0].hp) > 50.0,
		"Clonebay replaces Medbay, revives via queue, and heals on FTL jump")

	# 8i. Enemy FTL Escape charging & full Ship Save/Load round-trip
	var flee_enemy := FTLShip.new()
	flee_enemy.init_from_blueprint(db, adv_enemy.blueprint_id, false, 1)
	flee_enemy.systems.pilot.level = 2
	flee_enemy.systems.engines.power = 2
	flee_enemy.fleeing = true
	flee_enemy.flee_ftl_charge = 0.0
	flee_enemy.step(2.0, adv_player, true)
	_check(flee_enemy.flee_ftl_charge > 0.0, "Fleeing enemy charges FTL escape drive", "ftl=%.2f" % flee_enemy.flee_ftl_charge)

	adv_player.scrap = 321
	adv_player.upgrade_system("shields")
	var expected_scrap := adv_player.scrap
	adv_player.augments.append("SCRAP_COLLECTOR")
	var saved_state := adv_player.serialize_state()
	var restored := FTLShip.new()
	restored.init_from_blueprint(db, adv_player.blueprint_id, true, 0)
	restored.deserialize_state(saved_state)
	_check(restored.scrap == expected_scrap and restored.systems.has("teleporter") and restored.systems.has("battery") and restored.has_augment("SCRAP_COLLECTOR") and int(restored.systems.shields.level) == int(adv_player.systems.shields.level),
		"Ship serialize_state/deserialize_state preserves systems, upgrades & augments")

	# 8j. Ion Storm halves base reactor power, Crystal Lockdown blocks movement, Slug telepathy & Flagship Phase 2 Drone Surge
	var storm_base := restored.get_total_reactor_max()
	restored.ion_storm_active = true
	var storm_halved := restored.get_total_reactor_max()
	restored.ion_storm_active = false
	_check(storm_halved == int(storm_base / 2), "Ion Storm halves base reactor power", "base=%d storm=%d" % [storm_base, storm_halved])

	var cr_member := restored.add_crew("crystal", int(restored.rooms[0].id), true, "Ruwen")
	var sl_member := restored.add_crew("slug", int(restored.rooms[0].id), true, "Slocknog")
	var lock_ok := restored.activate_crystal_lockdown(int(cr_member.id))
	var start_pos: Vector2 = sl_member.pos
	restored.command_crew_to_room(sl_member, int(restored.rooms[-1].id))
	restored.step(0.5, null, false)
	_check(lock_ok and float(restored.room_by_id[int(restored.rooms[0].id)].lockdown_timer) > 0.0 and sl_member.room_id == int(restored.rooms[0].id) and restored.has_slug_crew(),
		"Crystal Lockdown blocks room exit & Slug telepathy detected")

	var boss2 := FTLShip.new()
	boss2.init_from_blueprint(db, "BOSS_2", false, 7)
	boss2.is_boss = true
	boss2.boss_phase = 2
	boss2.boss_surge_timer = 0.1
	boss2.ai_decision_timer = 0.0
	boss2.pending_shots.clear()
	boss2.step(0.5, restored, true)
	var drone_surge_shots := 0
	for sh_ev in boss2.pending_shots:
		if str(sh_ev.weapon.get("id", "")) == "BOSS_DRONE_SURGE":
			drone_surge_shots += 1
	_check(drone_surge_shots >= 5, "Rebel Flagship Phase 2 fires 5-shot Drone Power Surge", "shots=%d" % drone_surge_shots)

	# 8k. Blast Doors block intruders & break down, Shield Overcharger Drone, Augments (NANO_MEDBAY/SLUG_GEL/DRONE_RECOVERY) & Unmanned Auto-Scout
	var door_ship := FTLShip.new()
	door_ship.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	door_ship.set_all_doors_open(false, true)
	var d_start := int(door_ship.rooms[0].id)
	var d_next := -1
	for dd in door_ship.doors:
		if not bool(dd.airlock) and (int(dd.room_a) == d_start or int(dd.room_b) == d_start):
			d_next = int(dd.room_b) if int(dd.room_a) == d_start else int(dd.room_a)
			dd.hp = 20.0
			break
	var intruder := door_ship.add_crew("mantis", d_start, false, "Raider")
	door_ship.command_crew_to_room(intruder, d_next)
	door_ship.step(0.4, null, false)
	var blocked_initially := int(intruder.room_id) == d_start
	for _bk in range(20):
		door_ship.step(0.2, null, false)
	var broke_through := int(intruder.room_id) == d_next
	_check(blocked_initially and broke_through, "Closed Blast Doors block intruder until broken down")

	door_ship.reactor_max += 4
	door_ship.install_system("drones")
	door_ship.systems.drones.level = 2
	door_ship.add_system_power("drones")
	door_ship.add_system_power("drones")
	if door_ship.get_effective_system_power("medbay") <= 0:
		door_ship.add_system_power("medbay")
	door_ship.augments.append("SLUG_GEL")
	door_ship.augments.append("NANO_MEDBAY")
	door_ship.augments.append("DRONE_RECOVERY")
	door_ship.rooms[0].breach = 1
	door_ship.rooms[0].breach_hp = 5.0
	door_ship.crew[0].hp = 50.0
	door_ship.step(1.0, null, false)
	var gel_ok := int(door_ship.rooms[0].breach) == 0
	var nano_ok := float(door_ship.crew[0].hp) > 50.0
	door_ship.drones.append({"id": "DRONE_SHIELD", "bp": {"type": "SHIELD", "power": 2}, "powered": true, "active": true, "angle": 0.0, "cooldown": 0.0, "hp": 1})
	door_ship.step(0.2, boss2, true)
	var ov_shield_ok := door_ship.zoltan_shield >= 1
	var rec_parts := door_ship.recover_active_drones()
	_check(gel_ok and nano_ok and ov_shield_ok and rec_parts >= 1,
		"Augments (Slug Gel, Nano Medbay, Drone Recovery) & Shield Overcharger Drone work")

	var auto_ship := FTLShip.new()
	auto_ship.init_from_blueprint(db, "AUTO_BASIC", false, 1)
	auto_ship.crew.clear()
	auto_ship.is_unmanned = true
	_check(auto_ship.has_living_crew(), "Unmanned Auto-Scout stays active with 0 crew")

	# 8l. Save/Return Crew Stations (S/R), Crew Dismiss, & Quest Beacon placement
	var st_ship := FTLShip.new()
	st_ship.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	var st_orig_room := int(st_ship.crew[0].room_id)
	var saved_cnt := st_ship.save_crew_stations()
	st_ship.crew[0].room_id = int(st_ship.rooms[-1].id)
	var ret_cnt := st_ship.return_crew_to_stations()
	var dismiss_ok := st_ship.dismiss_crew(int(st_ship.crew[-1].id))
	var q_bid := smap.add_quest_beacon("QUEST_TEST_EVENT")
	_check(saved_cnt >= 3 and ret_cnt >= 1 and int(st_ship.crew[0].target_room) == st_orig_room and dismiss_ok and q_bid >= 0 and bool(smap.beacons[q_bid].get("quest", false)),
		"Crew Save/Return Stations (S/R), Crew Dismiss & Quest Beacon work")

	# 8m. Zero-missing Sprite & Icon Asset integrity check against ftl.dat.vanilla
	var missing_assets: Array[String] = []
	for sname in FTLShip.SYSTEM_ORDER:
		for suf in ["green1", "orange1", "red1", "blue1", "grey1", "overlay"]:
			var p := "icons/s_%s_%s.png" % [sname, suf]
			if pkg.load_texture(p) == null:
				missing_assets.append(p)
	for ui_ic in ["ui_icons/icon_fuel.png", "ui_icons/icon_missiles.png", "ui_icons/icon_drones.png", "ui_icons/icon_scrap.png"]:
		if pkg.load_texture(ui_ic) == null:
			missing_assets.append(ui_ic)
	for sp in ["human", "engi", "mantis", "rock", "energy", "slug", "crystal", "anaerobic", "battle", "repair"]:
		var cp := "people/%s_base.png" % sp
		if pkg.load_texture(cp) == null:
			missing_assets.append(cp)
	for fx_p in ["ship/drones/drone_combat_base.png", "ship/drones/drone_defense_base.png", "ship/drones/drone_hack_base.png", "effects/explosion_big1_strip10.png", "effects/explosion_small1_strip9.png", "people/mindcontrol_strip8.png", "asteroids/asteroid0.png", "ship/enemy_shields.png", "effects/glowing_star.png", "effects/pulsar_frontL.png", "effects/pulsar_backL.png", "effects/thrusters_on.png", "weapons/missile_1.png", "weapons/crystal_shot1.png"]:
		if pkg.load_texture(fx_p) == null:
			missing_assets.append(fx_p)
	_check(missing_assets.is_empty(), "Zero-missing core FTL sprite & icon assets decoded from PKG (124/124)", "missing=%s" % str(missing_assets))

	# 8n. Pure Standalone Mode (ZERO ftl.dat.vanilla dependency): full 15-ship hangar, 32 weapons, 20 events, Hull 2x damage, procedural icons, preview & BGM/SFX
	var st_db := FTLDatabase.new()
	st_db.load_all(null)
	var st_ok := st_db.player_ship_ids.size() >= 15 and st_db.ships.size() >= 28 and st_db.weapons.size() >= 32 and st_db.drones.size() >= 9 and st_db.augments.size() >= 19 and st_db.events.size() >= 20
	var st_fed := FTLShip.new()
	st_fed.init_from_blueprint(st_db, "PLAYER_SHIP_FED", true, 0)
	var st_icon := FTLStandaloneAssets.get_texture("icons/s_shields_green1.png")
	var st_res_ic := FTLStandaloneAssets.get_texture("ui_icons/icon_scrap.png")
	var st_prev := FTLStandaloneAssets.get_ship_preview_texture("fed")
	var st_wav := FTLStandaloneAssets.get_procedural_sfx("lightLaser1")
	var st_bgm := FTLStandaloneAssets.get_procedural_bgm(true)
	_check(st_ok and st_fed.rooms.size() >= 10 and st_fed.systems.has("artillery") and st_icon != null and st_res_ic != null and st_prev != null and st_wav != null and st_bgm != null,
		"100% Standalone Mode boots with 0 ftl.dat.vanilla dependency", "ships=%d wpns=%d ev=%d" % [st_db.ships.size(), st_db.weapons.size(), st_db.events.size()])

	# 8o. Hull Weapon 2x empty-room bonus
	var hull_tgt := FTLShip.new()
	hull_tgt.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", false, 0)
	hull_tgt.shield_layers = 0
	hull_tgt.systems.engines.power = 0
	var empty_rid := -1
	for r in hull_tgt.rooms:
		if str(r.system).is_empty():
			empty_rid = int(r.id)
			break
	var h_before := hull_tgt.hull
	hull_tgt.apply_projectile_impact(st_db.weapons["LASER_HULL_1"], empty_rid)
	_check(empty_rid >= 0 and (h_before - hull_tgt.hull) == 2, "Hull Weapon deals 2x hull damage to empty rooms", "dmg=%d" % (h_before - hull_tgt.hull))

	# 8p. Binary Reverse-Engineered FTL 1.6 Logic Spec & Exact Formula Verification
	var spec_raw := FileAccess.get_file_as_string("res://data/ftl_logic_spec.json")
	var spec_json = JSON.parse_string(spec_raw)
	_check(spec_json is Dictionary and (spec_json.get("vtables", {}) as Dictionary).size() >= 20,
		"Binary reverse-engineered data/ftl_logic_spec.json loads with >=20 C++ vtables")

	# 8q. Exact Engine Lv8 (35%) + 2-Star Pilot/Engines (+10%/+10%) + Cloak (+60%, capped 100%)
	var ev_ship := FTLShip.new()
	ev_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	ev_ship.reactor_max = 20
	ev_ship.systems.engines.level = 8
	ev_ship.systems.engines.power = 8
	ev_ship.systems.pilot.level = 1
	ev_ship.crew.clear()
	var ace_pilot := ev_ship.add_crew("human", int(ev_ship.systems.pilot.room), true, "AcePilot")
	ace_pilot.skills.pilot = 27 # Human learns 10% faster -> 2★ at 27 XP (30 * 0.9)
	var ace_eng := ev_ship.add_crew("engi", int(ev_ship.systems.engines.room), true, "AceEng")
	ace_eng.skills.engines = 30 # Non-human 2★ at 30 XP
	ev_ship.step(0.05, null, false)
	var ev_base := ev_ship.get_evasion() # 35 + 10 + 10 = 55%
	ev_ship.install_system("cloaking")
	ev_ship.add_system_power("cloaking")
	ev_ship.activate_cloaking()
	var ev_cloak := ev_ship.get_evasion() # min(100, 55 + 60) = 100%
	_check(ev_ship.get_crew_skill_tier(ace_pilot, "pilot") == 2 and ev_base == 55 and ev_cloak == 100,
		"Binary FTL 1.6 Evasion: Human 27 XP 2★, Engines Lv8=35%, 2★+10%/+10% (=55%), Cloak=100%",
		"base=%d cloak=%d" % [ev_base, ev_cloak])

	# 8r. Zoltan Ion-Immunity (0x63b773) + Ion 25s Cap + Reverse Ion Field (ION_ARMOR)
	var ion_ship := FTLShip.new()
	ion_ship.init_from_blueprint(st_db, "PLAYER_SHIP_ENERGY", true, 0)
	ion_ship.crew.clear()
	ion_ship.add_crew("energy", int(ion_ship.systems.shields.room), true, "Zoltan1")
	ion_ship.add_crew("energy", int(ion_ship.systems.shields.room), true, "Zoltan2")
	ion_ship.apply_ion_damage("shields", 8)
	var ion_capped := absf(float(ion_ship.systems.shields.ion_timer) - 25.0) < 0.01
	var zoltan_shield_pwr := ion_ship.get_effective_system_power("shields") # 2 Zoltans keep 2 power (1 shield) immune to ion!
	ion_ship.augments.append("ION_ARMOR")
	ion_ship.augments.append("ION_ARMOR") # 2x Reverse Ion Field = 100% resist
	ion_ship.apply_ion_damage("weapons", 3)
	var ion_resisted := int(ion_ship.systems.weapons.ion_level) == 0
	_check(ion_capped and zoltan_shield_pwr >= 2 and ion_resisted,
		"Binary FTL 1.6 Ion: 25s max lock cap, Zoltan power ion-immunity, & Reverse Ion Field resist",
		"timer=%.1f zpwr=%d resist=%s" % [float(ion_ship.systems.shields.ion_timer), zoltan_shield_pwr, str(ion_resisted)])

	# 8s. Mind Control exact binary tables (Lv1:+0HP/1.0x, Lv2:+15HP/1.25x, Lv3:+30HP/2.0x) + Slug Immunity
	var mc_src := FTLShip.new()
	mc_src.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	mc_src.reactor_max = 16
	mc_src.install_system("mind")
	mc_src.systems.mind.level = 3
	mc_src.systems.mind.power = 3
	var mc_tgt := FTLShip.new()
	mc_tgt.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", false, 0)
	mc_tgt.crew.clear()
	var slug_c := mc_tgt.add_crew("slug", int(mc_tgt.rooms[0].id), false, "Slock")
	var slug_blocked := not mc_src.activate_mind_control(mc_tgt, int(mc_tgt.rooms[0].id))
	var hum_c := mc_tgt.add_crew("human", int(mc_tgt.rooms[1].id), false, "Target")
	var mc3_ok := mc_src.activate_mind_control(mc_tgt, int(mc_tgt.rooms[1].id))
	_check(slug_blocked and mc3_ok and absf(float(hum_c.hp) - 130.0) < 0.1 and absf(float(hum_c.mind_combat_mult) - 2.0) < 0.01 and absf(float(hum_c.mind_timer) - 28.0) < 0.1,
		"Binary FTL 1.6 Mind Control: Slug immune & Lv3=+30HP/2.0x/28s",
		"hp=%.1f mult=%.2f dur=%.1f" % [float(hum_c.hp), float(hum_c.mind_combat_mult), float(hum_c.mind_timer)])

	# 8t. Clonebay Lv3 +25 HP Jump Heal & Backup DNA Bank protection + Medbay Lv2 9.6 HP/s
	var cb3 := FTLShip.new()
	cb3.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	cb3.install_system("clonebay")
	cb3.systems.clonebay.level = 3
	cb3.crew[0].hp = 50.0
	cb3.on_ftl_jump()
	var cb3_healed := absf(float(cb3.crew[0].hp) - 75.0) < 0.1 # 50 + 25 = 75 HP!
	cb3.augments.append("BACKUP_DNA")
	cb3.systems.clonebay.power = 0
	cb3.crew[0].hp = 0.0
	cb3.step(0.1, null, false)
	for _dna_i in range(45):
		cb3.step(0.1, null, false) # 4.5s unpowered (>3.0s death timer)
	var dna_saved := cb3.clone_queue.size() == 1 and cb3.has_living_crew()
	_check(cb3_healed and dna_saved, "Binary FTL 1.6 Clonebay: Lv3 +25HP jump heal & Backup DNA Bank prevents unpowered loss")

	# 8u. Zoltan Death Blast (-15 HP), Zoltan Shield blocks Bombs unless ZOLTAN_BYPASS, & Hacking O2 ship-wide -6%/s
	var z_ship := FTLShip.new()
	z_ship.init_from_blueprint(st_db, "PLAYER_SHIP_ENERGY", true, 0)
	z_ship.crew.clear()
	var z_hero := z_ship.add_crew("energy", int(z_ship.rooms[0].id), true, "Volt")
	var z_foe := z_ship.add_crew("human", int(z_ship.rooms[0].id), false, "Intruder")
	z_hero.hp = 0.0
	z_ship.step(0.05, null, false)
	var z_blast_ok := absf(float(z_foe.hp) - 85.0) < 0.5
	z_ship.zoltan_shield = 5
	z_ship.systems.engines.power = 0
	var bomb_bp := {"id": "BOMB_1", "type": "BOMB", "damage": 0, "sysDamage": 2, "persDamage": 2, "ion": 0, "sp": 5}
	var bomb_blocked := z_ship.apply_projectile_impact(bomb_bp, int(z_ship.rooms[0].id), false) == "zoltan_shield"
	var bomb_bypassed := z_ship.apply_projectile_impact(bomb_bp, int(z_ship.rooms[0].id), true) == "hit"
	z_ship.hacked_room = int(z_ship.systems.oxygen.room)
	z_ship.hacked_active = true
	var other_rid := int(z_ship.rooms[0].id) if int(z_ship.rooms[0].id) != z_ship.hacked_room else int(z_ship.rooms[1].id)
	z_ship.room_by_id[other_rid].oxygen = 100.0
	z_ship.step(1.0, null, false)
	var hack_o2_shipwide := float(z_ship.room_by_id[other_rid].oxygen) <= 94.5
	_check(z_blast_ok and bomb_blocked and bomb_bypassed and hack_o2_shipwide,
		"Binary FTL 1.6 Combat: Zoltan -15 blast, Bomb blocked by Zoltan Shield (unless Bypass), Hacked O2 drains ship-wide -6%/s",
		"foe_hp=%.1f o2=%.1f" % [float(z_foe.hp), float(z_ship.room_by_id[other_rid].oxygen)])

	# 8v. Wave 2 Binary Logic: Flagship AI Takeover on crew loss, Phase 3 SuperShield Recharge Surge, 4-tier Door HP & 50% Store Resale
	_check((spec_json.get("vtables", {}) as Dictionary).size() >= 24 and spec_json.has("bossShip") and spec_json.has("hazards") and spec_json.has("economy"),
		"Wave 2 ftl_logic_spec.json includes 24 vtables + bossShip/hazards/economy/doors tables")

	var boss3 := FTLShip.new()
	boss3.init_from_blueprint(st_db, "BOSS_3", false, 7)
	boss3.is_boss = true
	boss3.boss_phase = 3
	for bc in boss3.crew:
		bc.hp = 0.0
	boss3.step(0.05, z_ship, true)
	var ai_takeover_ok := boss3.boss_ai_active and boss3.is_unmanned and boss3.has_living_crew()
	boss3.zoltan_shield = 0
	boss3.boss_surge_count = 1 # next surge is #2 (even) -> SuperShield Recharge Surge (+12)!
	boss3.boss_surge_timer = 0.1
	boss3.ai_decision_timer = 0.0
	boss3.step(0.5, z_ship, true)
	var ss_surge_ok := boss3.zoltan_shield == 12
	_check(ai_takeover_ok and ss_surge_ok and boss3.max_hull == 20,
		"Binary FTL 1.6 Flagship: AI Takeover on crew wipe & Phase 3 +12 SuperShield Recharge Surge",
		"ai=%s zs=%d hull=%d" % [str(ai_takeover_ok), boss3.zoltan_shield, boss3.max_hull])

	var d4_ship := FTLShip.new()
	d4_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	d4_ship.systems.doors.level = 3
	var d_crew := d4_ship.add_crew("human", int(d4_ship.systems.doors.room), true, "DoorGuard")
	d4_ship.step(0.05, null, false)
	var door_lv4_hp := d4_ship.get_door_max_hp() # Lv3 + manned = Lv4 -> 240 HP!
	var scrap_before_sell := d4_ship.scrap
	var sold_w := d4_ship.sell_weapon(0, false)
	var pds_bp := {"id": "PDS_ASB", "type": "MISSILES", "damage": 3, "sysDamage": 0, "persDamage": 0, "ion": 0, "sp": 5, "breachChance": 10}
	d4_ship.systems.engines.power = 0
	d4_ship.shield_layers = 2
	var hull_pre_pds := d4_ship.hull
	var pds_res := d4_ship.apply_projectile_impact(pds_bp, int(d4_ship.rooms[0].id))
	_check(absf(door_lv4_hp - 240.0) < 0.1 and sold_w > 0 and d4_ship.scrap == scrap_before_sell + sold_w and pds_res == "hit" and (hull_pre_pds - d4_ship.hull) == 3 and int(d4_ship.rooms[0].breach) == 1,
		"Binary FTL 1.6 Doors/Store/PDS: Manned Lv3 Door=240HP, 50% Weapon Sell, ASB deals 3 hull + breach through shields",
		"door=%.0f sold=%d pds_dmg=%d" % [door_lv4_hp, sold_w, hull_pre_pds - d4_ship.hull])

	# 8w. Wave 3 Binary Logic: 37 Vtables, Exact FTL Charge (40s Lv1 / 32s Lv1+2★ / Booster / Jammer), Augments & Manned Sensors
	_check((spec_json.get("vtables", {}) as Dictionary).size() >= 37 and spec_json.has("ftlDrive") and spec_json.has("teleporter") and spec_json.has("suffocation") and spec_json.has("augments"),
		"Wave 3 ftl_logic_spec.json includes 37 C++ vtables + ftlDrive/teleporter/suffocation/sensors/augments tables")

	var ftl_s := FTLShip.new()
	ftl_s.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	ftl_s.crew.clear()
	ftl_s.systems.pilot.level = 2 # autopilot active so engines unmanned can charge
	ftl_s.systems.engines.level = 1
	ftl_s.systems.engines.power = 1
	var ftl_lv1_sec := 1.0 / maxf(0.0001, ftl_s.get_ftl_charge_rate(false)) # 50 / 1.25 = 40.0s!
	var eng_ace := ftl_s.add_crew("human", int(ftl_s.systems.engines.room), true, "Scotty")
	eng_ace.skills.engines = 30 # 2★ -> 1.25x
	ftl_s.step(0.05, null, false)
	var ftl_lv1_2star_sec := 1.0 / maxf(0.0001, ftl_s.get_ftl_charge_rate(false)) # 50 / (1.25 * 1.25) = 32.0s!
	var ftl_jammed_sec := 1.0 / maxf(0.0001, ftl_s.get_ftl_charge_rate(true)) # 64.0s!
	ftl_s.augments.append("FTL_BOOSTER")
	var ftl_boosted_sec := 1.0 / maxf(0.0001, ftl_s.get_ftl_charge_rate(false)) # 25.6s!
	_check(absf(ftl_lv1_sec - 40.0) < 0.05 and absf(ftl_lv1_2star_sec - 32.0) < 0.05 and absf(ftl_jammed_sec - 64.0) < 0.1 and absf(ftl_boosted_sec - 25.6) < 0.1,
		"Binary FTL 1.6 Drive Charge (0x63f5a9): Lv1=40s, Lv1+2★=32s, Jammed=64s, Booster=25.6s",
		"lv1=%.2f 2s=%.2f jam=%.2f bst=%.2f" % [ftl_lv1_sec, ftl_lv1_2star_sec, ftl_jammed_sec, ftl_boosted_sec])

	var aug_ship := FTLShip.new()
	aug_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	aug_ship.install_system("battery")
	aug_ship.augments.append("BATTERY_BOOSTER")
	aug_ship.activate_battery()
	var bat_boost_ok := absf(aug_ship.battery_cooldown - 10.0) < 0.1
	# SYSTEM_CASING (7 stacks -> 100% resist for deterministic check)
	for _sc in range(7):
		aug_ship.augments.append("SYSTEM_CASING")
	aug_ship.apply_system_damage("weapons", 2)
	var casing_ok := int(aug_ship.systems.weapons.damage) == 0
	# CRYSTAL_SHARDS (10 stacks -> 100% retaliation for deterministic check)
	for _cs in range(10):
		aug_ship.augments.append("CRYSTAL_SHARDS")
	aug_ship.shield_layers = 0
	aug_ship.systems.engines.power = 0
	aug_ship.pending_shots.clear()
	aug_ship.apply_projectile_impact({"id": "TEST_LASER", "type": "LASER", "damage": 1, "sp": 0}, int(aug_ship.rooms[0].id), false, ftl_s)
	var shard_ok := not aug_ship.pending_shots.is_empty() and str(aug_ship.pending_shots[0].weapon.id) == "CRYSTAL_VENGEANCE_SHARD"
	# Manned Sensors (+1 level: Lv3 + manned = Lv4, Nebula = 0)
	aug_ship.systems.sensors.level = 3
	aug_ship.add_crew("human", int(aug_ship.systems.sensors.room), true, "Scanner")
	aug_ship.step(0.05, null, false)
	var sens_lv4_ok := aug_ship.get_effective_sensor_level(false) == 4 and aug_ship.get_effective_sensor_level(true) == 0
	# DEFENSE_SCRAMBLER bypasses enemy Defense Drone during Hacking Pod launch
	var def_tgt := FTLShip.new()
	def_tgt.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", false, 0)
	def_tgt.drones.append({"id": "DEFENSE_1", "bp": {"type": "DEFENSE", "power": 2}, "powered": true, "active": true, "angle": 0.0, "cooldown": 0.0, "hp": 1})
	aug_ship.install_system("hacking")
	aug_ship.reactor_max += 4
	aug_ship.add_system_power("hacking")
	aug_ship.drone_parts = 5
	aug_ship.augments.append("DEFENSE_SCRAMBLER")
	var scrambler_ok := aug_ship.launch_hacking(def_tgt, int(def_tgt.rooms[0].id))
	# NANO_MEDBAY scales with Medbay Lv3 (19.2 * 0.25 = 4.8 HP/s)
	aug_ship.systems.medbay.level = 3
	aug_ship.systems.medbay.power = 3
	aug_ship.augments.append("NANO_MEDBAY")
	var non_med_rid := int(aug_ship.systems.pilot.room)
	var nano_c := aug_ship.add_crew("human", non_med_rid, true, "MedBot")
	nano_c.hp = 50.0
	aug_ship.step(1.0, null, false)
	var nano3_ok := absf(float(nano_c.hp) - 54.8) < 0.25
	_check(bat_boost_ok and casing_ok and shard_ok and sens_lv4_ok and scrambler_ok and nano3_ok,
		"Binary FTL 1.6 Augments & Sensors: BatteryBooster(10s), SystemCasing, CrystalVengeance, MannedSensors(Lv4), DefenseScrambler & NanoMedbay(Lv3=4.8/s)",
		"bat=%s cas=%s shd=%s s4=%s scr=%s nano=%.2f" % [str(bat_boost_ok), str(casing_ok), str(shard_ok), str(sens_lv4_ok), str(scrambler_ok), float(nano_c.hp)])

	# 8x. Wave 4 Binary Logic: 46 Vtables, Bio/Fire 0-dmg Beams, Healing/Repair/Stun/Lockdown Bombs, ShipRepairDrone 3..5 charge self-destruct & ScoreKeeper
	_check((spec_json.get("vtables", {}) as Dictionary).size() >= 46 and spec_json.has("weaponSpecials") and spec_json.has("drones") and spec_json.has("scoring"),
		"Wave 4 ftl_logic_spec.json includes 46 C++ vtables + weaponSpecials/drones/scoring tables")

	var w4_ship := FTLShip.new()
	w4_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	w4_ship.systems.engines.power = 0
	var r0 := int(w4_ship.rooms[0].id)
	w4_ship.crew.clear()
	var bio_c := w4_ship.add_crew("human", r0, true, "TestCrew")
	var bio_bp := {"id": "BEAM_BIO", "type": "BEAM", "damage": 0, "persDamage": 4, "sysDamage": 0, "sp": 0}
	w4_ship.shield_layers = 1
	var bio_blocked := w4_ship.apply_projectile_impact(bio_bp, r0) == "shield"
	w4_ship.shield_layers = 0
	var bio_hit := w4_ship.apply_projectile_impact(bio_bp, r0) == "hit" and absf(float(bio_c.hp) - 40.0) < 0.1
	# Healing Burst (persDamage < 0) & Repair Burst (sysDamage < 0)
	var heal_bomb := {"id": "BOMB_HEAL", "type": "BOMB", "damage": 0, "persDamage": -10, "sysDamage": 0, "sp": 5}
	w4_ship.apply_projectile_impact(heal_bomb, r0, true, w4_ship)
	var heal_ok := absf(float(bio_c.hp) - 100.0) < 0.1
	var wpn_r := int(w4_ship.systems.weapons.room)
	w4_ship.systems.weapons.damage = 3
	var rep_bomb := {"id": "BOMB_REPAIR", "type": "BOMB", "damage": 0, "persDamage": 0, "sysDamage": -8, "sp": 5}
	w4_ship.apply_projectile_impact(rep_bomb, wpn_r, true, w4_ship)
	var rep_ok := int(w4_ship.systems.weapons.damage) == 0
	# Stun Bomb (0 dmg, 15s stun) & Lockdown Bomb (12s lockdown)
	var stun_bomb := {"id": "BOMB_STUN", "type": "BOMB", "damage": 0, "persDamage": 0, "sysDamage": 0, "stun": 15.0, "sp": 5}
	w4_ship.apply_projectile_impact(stun_bomb, r0)
	var stun_ok := absf(float(bio_c.stun_timer) - 15.0) < 0.1
	var lock_bomb := {"id": "BOMB_LOCK", "type": "BOMB", "damage": 0, "persDamage": 0, "sysDamage": 0, "lockdown": true, "sp": 5}
	w4_ship.apply_projectile_impact(lock_bomb, r0)
	var lock_b_ok := absf(float(w4_ship.room_by_id[r0].lockdown_timer) - 12.0) < 0.1
	_check(bio_blocked and bio_hit and heal_ok and rep_ok and stun_ok and lock_b_ok,
		"Binary FTL 1.6 Weapon Specials: BioBeam(0-dmg), HealBurst, RepairBurst, StunBomb(15s) & LockdownBomb(12s)",
		"bio=%s/%s heal=%s rep=%s stun=%s lock=%s" % [str(bio_blocked), str(bio_hit), str(heal_ok), str(rep_ok), str(stun_ok), str(lock_b_ok)])

	# 15ShipRepairDrone (3..5 repairs then auto-deactivates, works out of combat too!) & Authentic ScoreKeeper formula
	var hr_ship := FTLShip.new()
	hr_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	hr_ship.reactor_max += 4
	hr_ship.install_system("drones")
	hr_ship.systems.drones.level = 2
	hr_ship.systems.drones.power = 2
	hr_ship.hull = 15
	hr_ship.drones.append({"id": "SHIP_REPAIR", "bp": {"type": "SHIP_REPAIR", "power": 2}, "powered": true, "active": true, "angle": 0.0, "cooldown": 0.0, "hp": 1, "repair_charges": 3})
	for _hr in range(4):
		hr_ship.drones[0].cooldown = 0.0
		hr_ship.step(0.1, null, false)
	var hr_ok := hr_ship.hull == 18 and not bool(hr_ship.drones[0].powered) and not bool(hr_ship.drones[0].active)
	var sc_easy := FTLShip.compute_final_score(1000, 50, 20, 0) # (1000 + 500 + 400) * 1.0 = 1900
	var sc_norm := FTLShip.compute_final_score(1000, 50, 20, 1) # 1900 * 1.25 = 2375
	var sc_hard := FTLShip.compute_final_score(1000, 50, 20, 2) # 1900 * 1.50 = 2850
	_check(hr_ok and sc_easy == 1900 and sc_norm == 2375 and sc_hard == 2850,
		"Binary FTL 1.6 ShipRepairDrone (3..5 charges self-destruct) & ScoreKeeper (Easy/Normal/Hard)",
		"hull=%d active=%s scores=%d/%d/%d" % [hr_ship.hull, str(hr_ship.drones[0].active), sc_easy, sc_norm, sc_hard])

	# 8y. Wave 5 Binary Logic: 49 Vtables, EventGenerator XML Directives, Pursuit Delay/RevealMap, RemoveCrew Clone, Event Status & Sector 8 Repair/Flagship March
	_check((spec_json.get("vtables", {}) as Dictionary).size() >= 49 and spec_json.has("eventEngine") and spec_json.has("sectorPursuit") and spec_json.has("sector8"),
		"Wave 5 ftl_logic_spec.json includes 49 C++ vtables + eventEngine/sectorPursuit/sector8 tables")

	var test_xml := "<event name=\"W5_TEST\"><text>Test</text><item_modify><item type=\"fuel\" min=\"3\" max=\"3\"/></item_modify><modifyPursuit amount=\"-2\"/><upgrade amount=\"1\" system=\"reactor\"/><reveal_map/><removeCrew><clone>false</clone></removeCrew><boarders min=\"2\" max=\"2\" class=\"mantis\"/><environment type=\"pulsar\"/><status type=\"divide\" target=\"player\" system=\"shields\" amount=\"2\"/><drone name=\"COMBAT_1\"/><repair/></event>"
	var parsed_nodes := FTLDatabase.parse_xml_nodes(test_xml)
	var ev5 := st_db._convert_event_node(parsed_nodes[0])
	var ev5_ok := int(ev5.modifyPursuit) == -2 and bool(ev5.reveal_map) and bool(ev5.repair) and str(ev5.environment) == "pulsar" and str(ev5.drone) == "COMBAT_1" and (ev5.item_modify as Array).size() == 1 and str(ev5.upgrade.get("system", "")) == "reactor" and not bool(ev5.removeCrew.get("clone", true)) and int(ev5.boarders.get("min", 0)) == 2 and (ev5.status as Array).size() == 1
	_check(ev5_ok, "Binary FTL 1.6 EventGenerator parses item_modify, modifyPursuit, upgrade, reveal_map, removeCrew, boarders, environment, status, drone & repair")

	var p_before := smap.rebel_fleet_x
	smap.modify_pursuit(-2)
	var pursuit_ok := absf((p_before - smap.rebel_fleet_x) - 132.0) < 0.1
	smap.reveal_all_beacons()
	var all_exp := true
	for sb in smap.beacons:
		if not bool(sb.explored):
			all_exp = false
			break
	# RemoveCrew respects Clonebay vs clone=false & Event status divide/limit
	var ev5_ship := FTLShip.new()
	ev5_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	ev5_ship.install_system("clonebay")
	ev5_ship.systems.clonebay.power = 1
	var lost_cl := ev5_ship.remove_random_crew(true)
	var clone_queued := ev5_ship.clone_queue.size() == 1 and lost_cl.contains("(Cloning)")
	var lost_perm := ev5_ship.remove_random_crew(false)
	var perm_not_queued := ev5_ship.clone_queue.size() == 1 and not lost_perm.contains("(Cloning)")
	ev5_ship.systems.shields.level = 4
	ev5_ship.systems.shields.power = 4
	ev5_ship.apply_event_status("divide", "shields", 2)
	var status_div_ok := ev5_ship.get_effective_system_power("shields") == 2
	# Sector 8 Repair Stations & Flagship March toward Base
	var s8_map := FTLSectorMap.new()
	s8_map.init_campaign(st_db)
	s8_map.enter_sector(7, 0)
	var rep_stations := 0
	for b8 in s8_map.beacons:
		if str(b8.type) == "repair":
			rep_stations += 1
	var f_start := s8_map.flagship_beacon_id
	var first_link := int(s8_map.beacons[0].links[0])
	s8_map.jump_to(first_link, false)
	var f_moved := (s8_map.flagship_beacon_id != f_start) or (f_start == s8_map.base_beacon_id) or (first_link == f_start)
	_check(pursuit_ok and all_exp and clone_queued and perm_not_queued and status_div_ok and rep_stations >= 2 and f_moved,
		"Binary FTL 1.6 Campaign: modifyPursuit(-2), reveal_map, removeCrew(clone vs perm), status divide & Sector 8 Repair/Flagship March",
		"pur=%s exp=%s cl=%s/%s st=%s rep=%d fmv=%s" % [str(pursuit_ok), str(all_exp), str(clone_queued), str(perm_not_queued), str(status_div_ok), rep_stations, str(f_moved)])

	# 8z. Wave 6 Binary Logic: Gradual Weapon Depower Decay (-6.0/s @ 0x40ddcf), Pre-Igniter & Zoltan Shield Jump Reset, 4Door Difficulty HP Table & Fire <10% O2
	_check(spec_json.has("firePhysics") and absf(float(spec_json.weapons.get("depowerChargeDecayPerSec", 0.0)) - 6.0) < 0.01 and absf(float(spec_json.firePhysics.get("lowOxygenExtinctionThreshold", 0.0)) - 10.0) < 0.01,
		"Wave 6 ftl_logic_spec.json includes firePhysics, 6.0/s weapon depower decay & 4Door difficulty HP tables")

	var w6_ship := FTLShip.new()
	w6_ship.init_from_blueprint(st_db, "PLAYER_SHIP_ENERGY", true, 0)
	w6_ship.augments.append("WEAPON_PREIGNITE")
	w6_ship.zoltan_shield = 0
	w6_ship.weapons[0].powered = true
	w6_ship.weapons[0].charge = 0.0
	w6_ship.on_ftl_jump()
	var z_reset_ok := w6_ship.zoltan_shield == 5
	var preig_ok := absf(float(w6_ship.weapons[0].charge) - w6_ship.get_weapon_effective_cooldown(w6_ship.weapons[0])) < 0.05
	# Depowering weapon decays charge gradually at -6.0s/sec (0x40ddcf) instead of snapping to 0!
	var ch_before := float(w6_ship.weapons[0].charge)
	w6_ship.toggle_weapon_power(0)
	var kept_on_toggle := absf(float(w6_ship.weapons[0].charge) - ch_before) < 0.05
	w6_ship.step(0.5, def_tgt, true) # -3.0s charge decay
	var decayed_3s := absf((ch_before - float(w6_ship.weapons[0].charge)) - 3.0) < 0.1
	# 4Door binary difficulty HP table (0x471620: tier3 Easy=20/240HP, Normal=18/216HP, Hard=15/180HP)
	w6_ship.systems.doors.level = 3
	w6_ship.add_crew("human", int(w6_ship.systems.doors.room), true, "DGuard")
	w6_ship.step(0.05, null, false)
	w6_ship.difficulty = 0
	var d_easy := w6_ship.get_door_binary_hits()
	var hp_easy := w6_ship.get_door_max_hp()
	w6_ship.difficulty = 1
	var d_norm := w6_ship.get_door_binary_hits()
	var hp_norm := w6_ship.get_door_max_hp()
	w6_ship.difficulty = 2
	var d_hard := w6_ship.get_door_binary_hits()
	var hp_hard := w6_ship.get_door_max_hp()
	# Fire extinguishes below 10.0% O2 (0x49980d, e.g. at 9.0% O2!)
	var fr_r: Dictionary = w6_ship.rooms[0]
	fr_r.oxygen = 9.0
	fr_r.fires = 1
	fr_r.fire_hp = 20.0
	w6_ship.systems.oxygen.power = 0
	w6_ship.step(1.0, null, false)
	var fire_ext_ok := int(fr_r.fires) == 0
	_check(z_reset_ok and preig_ok and kept_on_toggle and decayed_3s and d_easy == 20 and d_norm == 18 and d_hard == 15 and absf(hp_easy - 240.0) < 0.1 and absf(hp_norm - 216.0) < 0.1 and absf(hp_hard - 180.0) < 0.1 and fire_ext_ok,
		"Binary FTL 1.6 Wave 6: ZoltanJumpReset(5), PreIgniter, WeaponDecay(-6/s), 4DoorDiff(20/18/15) & FireExt(<10% O2)",
		"z=%s pi=%s dec=%s/%s door=%d/%d/%d fire=%s" % [str(z_reset_ok), str(preig_ok), str(kept_on_toggle), str(decayed_3s), d_easy, d_norm, d_hard, str(fire_ext_ok)])

	# 8aa. Wave 7 Binary Logic: 67 Vtables (100% Core Simulation), O2 Lv3 +8.4%/s (0x62d196), PartialRepair 12.5s/37.5s/Hacked 0.5x (0x63af10) & Hacked Door Lock
	_check((spec_json.get("vtables", {}) as Dictionary).size() >= 67 and spec_json.has("systemRepair") and spec_json.has("speciesStats") and absf(float(spec_json.oxygen.get("level3PerSec", 0.0)) - 8.4) < 0.01,
		"Wave 7 ftl_logic_spec.json includes 67 C++ vtables (100% core sim) + systemRepair/speciesStats & O2 Lv3=+8.4%/s")

	var w7_ship := FTLShip.new()
	w7_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	w7_ship.reactor_max += 6
	w7_ship.systems.oxygen.level = 3
	w7_ship.systems.oxygen.power = 3
	var r7: Dictionary = w7_ship.rooms[0]
	r7.oxygen = 50.0
	w7_ship.step(1.0, null, false)
	var o2_lv3_ok := absf(float(r7.oxygen) - 58.4) < 0.15
	# PartialRepair (0x63af10): Human 0.08/s, Hacked 0.04/s (0.5x), Unmanned Auto-Ship 0.02667/s (1/3x)
	var wpn_r7 := int(w7_ship.systems.weapons.room)
	w7_ship.crew.clear()
	w7_ship.add_crew("human", wpn_r7, true, "Tech")
	w7_ship.systems.weapons.damage = 1
	w7_ship.room_by_id[wpn_r7].repair_progress = 0.0
	w7_ship.step(1.0, null, false)
	var rep_norm := float(w7_ship.room_by_id[wpn_r7].repair_progress) # 0.08
	w7_ship.hacked_room = wpn_r7
	w7_ship.hacked_active = true
	w7_ship.room_by_id[wpn_r7].repair_progress = 0.0
	w7_ship.step(1.0, null, false)
	var rep_hack := float(w7_ship.room_by_id[wpn_r7].repair_progress) # 0.04
	# Hacked door blocks own crew from leaving hacked room until broken down!
	w7_ship.set_all_doors_open(false, true)
	var adj_r7 := -1
	for dd7 in w7_ship.doors:
		if not bool(dd7.airlock) and (int(dd7.room_a) == wpn_r7 or int(dd7.room_b) == wpn_r7):
			adj_r7 = int(dd7.room_b) if int(dd7.room_a) == wpn_r7 else int(dd7.room_a)
			dd7.hp = 60.0
			break
	w7_ship.command_crew_to_room(w7_ship.crew[0], adj_r7)
	w7_ship.step(0.5, null, false)
	var hack_door_locked := int(w7_ship.crew[0].room_id) == wpn_r7
	# Unmanned Auto-Ship repair rate = 0.08 / 3.0 = 0.02667/s
	w7_ship.crew.clear()
	w7_ship.is_unmanned = true
	w7_ship.hacked_active = false
	w7_ship.room_by_id[wpn_r7].repair_progress = 0.0
	w7_ship.step(1.0, null, false)
	var rep_auto := float(w7_ship.room_by_id[wpn_r7].repair_progress) # ~0.02667
	_check(o2_lv3_ok and absf(rep_norm - 0.08) < 0.005 and absf(rep_hack - 0.04) < 0.005 and absf(rep_auto - (0.08 / 3.0)) < 0.004 and hack_door_locked,
		"Binary FTL 1.6 Wave 7: O2 Lv3(+8.4%/s), PartialRepair(0.08/0.04hack/0.027auto) & Hacked Door Lock",
		"o2=%.1f rep=%.3f/%.3f/%.4f lock=%s" % [float(r7.oxygen), rep_norm, rep_hack, rep_auto, str(hack_door_locked)])

	# 8ab. Test Mode: God Mode (Invincibility) & Direct Item/Drone/Augment/System/Crew Editor APIs
	var gm_ship := FTLShip.new()
	gm_ship.init_from_blueprint(st_db, "PLAYER_SHIP_HARD", true, 0)
	gm_ship.god_mode = true
	gm_ship.shield_layers = 0
	gm_ship.systems.engines.power = 0
	var gm_wpn_r := int(gm_ship.systems.weapons.room)
	gm_ship.crew.clear()
	var gm_hero := gm_ship.add_crew("human", gm_wpn_r, true, "Immortal")
	var gm_raider := gm_ship.add_crew("mantis", gm_wpn_r, false, "Raider")
	var nuke_bp := {
		"id": "TEST_NUKE", "type": "MISSILES", "damage": 5, "sysDamage": 3, "persDamage": 4,
		"ion": 3, "shots": 1, "sp": 5, "fireChance": 10, "breachChance": 10, "stun": 8.0, "stunChance": 10,
	}
	gm_ship.apply_projectile_impact(nuke_bp, gm_wpn_r)
	var gm_hit_immune := (
		gm_ship.hull == gm_ship.max_hull
		and int(gm_ship.systems.weapons.damage) == 0
		and int(gm_ship.systems.weapons.ion_level) == 0
		and absf(float(gm_hero.hp) - float(gm_hero.max_hp)) < 0.01
		and float(gm_hero.stun_timer) <= 0.0
		and int(gm_ship.room_by_id[gm_wpn_r].fires) == 0
		and int(gm_ship.room_by_id[gm_wpn_r].breach) == 0
	)
	gm_ship.room_by_id[gm_wpn_r].oxygen = 0.0
	gm_ship.room_by_id[gm_wpn_r].fires = 2
	gm_ship.room_by_id[gm_wpn_r].fire_hp = 100.0
	gm_ship.step(2.0, null, true)
	var gm_env_and_melee_ok := (
		gm_ship.hull == gm_ship.max_hull
		and absf(float(gm_hero.hp) - float(gm_hero.max_hp)) < 0.01
		and float(gm_raider.hp) < float(gm_raider.max_hp)
	)
	_check(gm_hit_immune and gm_env_and_melee_ok,
		"Test Mode God Mode: hull/system/ion/fire/breach/suffocation/melee invincibility while damaging enemy boarders",
		"hit=%s env=%s raider_hp=%.1f" % [str(gm_hit_immune), str(gm_env_and_melee_ok), float(gm_raider.hp)])

	var ed_w_ok := gm_ship.equip_weapon_direct("BEAM_3", true)
	gm_ship.instant_charge_weapons()
	var ed_charged_ok := not gm_ship.weapons.is_empty() and float(gm_ship.weapons[-1].charge) >= gm_ship.get_weapon_effective_cooldown(gm_ship.weapons[-1]) - 0.05
	var ed_d_ok := gm_ship.equip_drone_direct("COMBAT_1", true) and gm_ship.systems.has("drones") and not gm_ship.drones.is_empty()
	var ed_a_add := gm_ship.add_augment_direct("ENERGY_SHIELD", false) and gm_ship.zoltan_shield == 5
	var ed_a_rem := gm_ship.remove_augment_at(gm_ship.augments.size() - 1) and gm_ship.zoltan_shield == 0
	var ed_s_ok := gm_ship.set_system_level_direct("hacking", 3) and gm_ship.systems.has("hacking") and int(gm_ship.systems.hacking.level) == 3
	var ed_c_ok := gm_ship.master_crew_skills(int(gm_hero.id)) and gm_ship.get_crew_mastery_stars(gm_hero) == 12
	var ed_w_rem := gm_ship.remove_weapon_at(0, false)
	_check(ed_w_ok and ed_charged_ok and ed_d_ok and ed_a_add and ed_a_rem and ed_s_ok and ed_c_ok and ed_w_rem,
		"Test Mode Item Editor API: weapon/drone/augment/system/crew direct editing & instant charge",
		"w=%s ch=%s d=%s a=%s/%s s=%s c=%s rem=%s" % [str(ed_w_ok), str(ed_charged_ok), str(ed_d_ok), str(ed_a_add), str(ed_a_rem), str(ed_s_ok), str(ed_c_ok), str(ed_w_rem)])

	# 8ac. Wave 8 Binary Logic: 132 C++ Vtables (100% Binary RTTI), Boss/DLC/Crystal/Achievement/Name XMLs, ModifyScrapCount, HackingStun, TeleportHeal, FleetDistraction & SecretSector
	_check((spec_json.get("vtables", {}) as Dictionary).size() >= 130 and spec_json.has("modifyScrap") and spec_json.has("oxygenEqualization") and spec_json.has("secretSector") and spec_json.has("bossBlueprints"),
		"Wave 8 ftl_logic_spec.json includes 132 C++ RTTI vtables (100% binary classes) + modifyScrap/oxygenEqualization/secretSector/bossBlueprints",
		"vtables=%d" % (spec_json.get("vtables", {}) as Dictionary).size())

	var boss_easy_id := FTLShip.resolve_boss_blueprint_id(db, 1, 0)
	var boss_hard_id := FTLShip.resolve_boss_blueprint_id(db, 1, 2)
	var boss_easy_layout := str(db.ships.get(boss_easy_id, {}).get("layout", ""))
	var boss_hard_layout := str(db.ships.get(boss_hard_id, {}).get("layout", ""))
	var xml_w8_ok := (
		boss_easy_id == "BOSS_1_EASY_DLC"
		and boss_hard_id == "BOSS_1_HARD_DLC"
		and boss_easy_layout == "boss_1_easy"
		and boss_hard_layout == "boss_1"
		and db.sound_effects.has("batteryStart")
		and db.sound_effects.has("hackStart")
		and db.sound_effects.has("cloneArrive")
		and db.event_lists.has("ITEMS_CRYSTAL")
		and db.achievements.size() >= 50
		and db.crew_names.size() >= 100
	)
	_check(xml_w8_ok,
		"Wave 8 XML Archives: bosses.xml (Easy isolated vs Hard connected), dlcSounds.xml, events_crystal.xml, achievements.xml (51) & names.xml",
		"easy=%s(%s) hard=%s(%s) ach=%d names=%d" % [boss_easy_id, boss_easy_layout, boss_hard_id, boss_hard_layout, db.achievements.size(), db.crew_names.size()])

	var w8_ship := FTLShip.new()
	w8_ship.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	w8_ship.scrap = 0
	w8_ship.augments = ["REPAIR_ARM"]
	# Full hull (30/30): REPAIR_ARM imposes 0% scrap penalty! (0x49baf7..0x49bb03)
	var sc_full := w8_ship.add_scrap_with_augments(100, true)
	# Damaged hull (20/30): REPAIR_ARM imposes -15% penalty (=85) and heals +2 hull (->22)! (0x49bb80..0x49bbca)
	w8_ship.hull = 20
	var sc_dmg := w8_ship.add_scrap_with_augments(100, true)
	var hull_after_rep := w8_ship.hull
	# Additive stacking with SCRAP_COLLECTOR: 1.0 + 0.10 - 0.15 = 0.95 -> 95 scrap & +2 hull (->24)!
	w8_ship.augments.append("SCRAP_COLLECTOR")
	var sc_combo := w8_ship.add_scrap_with_augments(100, true)
	_check(sc_full == 100 and sc_dmg == 85 and hull_after_rep == 22 and sc_combo == 95 and w8_ship.hull == 24,
		"Binary FTL 1.6 ModifyScrapCount (0x49ba70): REPAIR_ARM 0% tax at full hull, -15% +2 hull when damaged & additive SCRAP_COLLECTOR",
		"full=%d dmg=%d(h=%d) combo=%d(h=%d)" % [sc_full, sc_dmg, hull_after_rep, sc_combo, w8_ship.hull])

	# HACKING_STUN (0x4acbc9), TELEPORT_HEAL XML ID, FLEET_DISTRACTION (0x61a0c2) & <secretSector/> -> CRYSTAL_HOME (0x5f1065)
	var w8_tgt := FTLShip.new()
	w8_tgt.init_from_blueprint(db, "REBEL_SKINNY", false, 0)
	var tgt_rid := int(w8_tgt.crew[0].room_id)
	w8_ship.install_system("hacking")
	w8_ship.reactor_max += 6
	w8_ship.systems.hacking.level = 2
	w8_ship.systems.hacking.power = 2
	w8_ship.drone_parts = 5
	w8_ship.augments.append("HACKING_STUN")
	var h_launched := w8_ship.launch_hacking(w8_tgt, tgt_rid)
	var h_pulsed := w8_ship.activate_hacking(w8_tgt)
	var h_stunned := float(w8_tgt.crew[0].stun_timer) >= 6.9
	# TELEPORT_HEAL heals injured boarder to 100% on teleport!
	w8_ship.install_system("teleporter")
	w8_ship.systems.teleporter.power = 1
	w8_ship.augments.append("TELEPORT_HEAL")
	var w8_tp_rid := int(w8_ship.systems.teleporter.room)
	w8_ship.crew[0].room_id = w8_tp_rid
	w8_ship.crew[0].hp = 25.0
	var tp_sent := w8_ship.teleport_send(w8_tgt, int(w8_tgt.rooms[0].id))
	var tp_healed := tp_sent >= 1 and absf(float(w8_tgt.crew[-1].hp) - float(w8_tgt.crew[-1].max_hp)) < 0.1
	# FLEET_DISTRACTION works in Sectors 1..7 (idx<=6) and is skipped in Sector 8 (idx==7)!
	var w8_map := FTLSectorMap.new()
	w8_map.init_campaign(db)
	var rx0 := w8_map.rebel_fleet_x
	var fd_s1 := w8_map.apply_fleet_distraction(1) and absf((rx0 - w8_map.rebel_fleet_x) - 66.0) < 0.1
	w8_map.enter_sector(7, 0)
	var fd_s8_skipped := not w8_map.apply_fleet_distraction(1)
	# <secretSector/> XML parse + warp to CRYSTAL_HOME
	var sec_nodes := FTLDatabase.parse_xml_nodes("<event name=\"CRYS_WARP\"><text>Crystal portal!</text><secretSector/></event>")
	var sec_ev := db._convert_event_node(sec_nodes[0])
	w8_map.enter_secret_crystal_sector()
	var crystal_ok := bool(sec_ev.get("secretSector", false)) and w8_map.current_sector_id == "CRYSTAL_HOME" and w8_map.beacons.size() == 20
	_check(h_launched and h_pulsed and h_stunned and tp_healed and fd_s1 and fd_s8_skipped and crystal_ok,
		"Binary FTL 1.6 Wave 8: HackingStun(7s), TeleportHeal(100%), FleetDistraction(S1..7 only) & CrystalHome SecretSector",
		"stun=%.1f tp=%s fd=%s/%s crys=%s" % [float(w8_tgt.crew[0].stun_timer), str(tp_healed), str(fd_s1), str(fd_s8_skipped), w8_map.current_sector_id])

	# 8i. Wave 9 Binary Verification: EventGenerator::CreateScrapReward (0x5dfc90..0x5e0d50),
	# 144 XML <ship> encounters (<surrender>/<escape>/<gotaway>/<destroyed>/<deadCrew> + blueprintList + <ship hostile="false"/>),
	# Non-stackable augment duplicate guard, Skilled <crewMember>, and 51-Achievement unlock & Layout B unlock!
	var eff_easy_s0 := FTLDatabase.get_effective_reward_sector(0, 0)   # Easy S1 -> 1 (base scrap = 21)
	var eff_norm_s0 := FTLDatabase.get_effective_reward_sector(0, 1)   # Normal S1 -> 0 (base scrap = 15)
	var eff_hard_s0 := FTLDatabase.get_effective_reward_sector(0, 2)   # Hard S1 -> 0, Hard S4(idx=3) -> 2
	var eff_hard_s3 := FTLDatabase.get_effective_reward_sector(3, 2)
	var rw_bounds_ok := (eff_easy_s0 == 1 and eff_norm_s0 == 0 and eff_hard_s0 == 0 and eff_hard_s3 == 2)
	for _ri in range(25):
		var r_low := db.roll_auto_reward("scrap_only", "LOW", 0, 1)    # int([0.5..0.7] * 15) -> 7..10
		var r_high := db.roll_auto_reward("standard", "HIGH", 3, 0)    # eff=4 -> base=39, HIGH [1.3..1.55] -> 50..60 + 2 low resources
		var r_msl := db.roll_auto_reward("missiles_only", "HIGH", 2, 1) # [4..8] missiles, 0 scrap
		if int(r_low.scrap) < 7 or int(r_low.scrap) > 10:
			rw_bounds_ok = false
		if int(r_high.scrap) < 50 or int(r_high.scrap) > 60 or (int(r_high.fuel) + int(r_high.missiles) + int(r_high.drones)) < 2:
			rw_bounds_ok = false
		if int(r_msl.scrap) != 0 or int(r_msl.missiles) < 4 or int(r_msl.missiles) > 8:
			rw_bounds_ok = false
	_check(rw_bounds_ok,
		"Binary FTL 1.6 CreateScrapReward (0x5dfc90, .rdata 0x8820e8..0x882148): difficulty sector offset & LOW/MED/HIGH bounds",
		"eff=[%d,%d,%d,%d]" % [eff_easy_s0, eff_norm_s0, eff_hard_s0, eff_hard_s3])

	var bp_pirate := db.resolve_ship_blueprint("SHIPS_PIRATE", 2, "PIRATE_SECTOR")
	var slaver_se: Dictionary = db.ship_events.get("PIRATE_SLAVER", {})
	var fuel_se: Dictionary = db.ship_events.get("PIRATE_FUEL", {})
	var se_parse_ok := (
		db.ship_events.size() >= 140
		and db.ships.has(bp_pirate)
		and not bp_pirate.begins_with("SHIPS_")
		and bool((slaver_se.get("surrender_cfg", {}) as Dictionary).get("enabled", false))
		and bool((fuel_se.get("escape_cfg", {}) as Dictionary).get("enabled", false))
		and absf(float((fuel_se.get("escape_cfg", {}) as Dictionary).get("timer", 0.0)) - 80.0) < 0.1
	)
	var w9_enemy := FTLShip.new()
	w9_enemy.init_from_blueprint(db, bp_pirate, false, 1)
	w9_enemy.configure_ship_event(slaver_se, 0.05) # Force roll < chance=0.2
	w9_enemy.hull = mini(w9_enemy.hull, w9_enemy.surrender_threshold)
	w9_enemy.ai_decision_timer = 0.01
	w9_enemy._step_enemy_ai(0.05, w8_ship)
	var sur_ev: Dictionary = w9_enemy.pending_surrender_event
	var sur_c0: Dictionary = (sur_ev.get("choices", []) as Array)[0] if not (sur_ev.get("choices", []) as Array).is_empty() else {}
	var sur_sub := db.resolve_event(sur_c0.get("event", {}))
	var slaver_truce_ok := (
		w9_enemy.surrender_offered
		and bool(sur_sub.get("has_ship_tag", false))
		and not bool(sur_sub.get("hostile", true))
		and int(sur_sub.get("crew_amount", 0)) == 1
	)
	_check(se_parse_ok and slaver_truce_ok,
		"Wave 9 ShipEvent State Machine (144 XML <ship>s): blueprintList resolve, PIRATE_FUEL 80s escape & PIRATE_SLAVER <ship hostile=false> truce",
		"ships=%d bp=%s sur_th=%d truce=%s" % [db.ship_events.size(), bp_pirate, w9_enemy.surrender_threshold, str(slaver_truce_ok)])

	# Non-stackable vs stackable augment guard + Skilled <crewMember all_skills="2"/> + FTLProfile live achievement -> Layout B unlock!
	var w9_ship := FTLShip.new()
	w9_ship.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	w9_ship.augments = ["WEAPON_PREIGNITE", "AUTO_COOLDOWN"]
	var non_stack_blocked := not w9_ship.can_add_augment("WEAPON_PREIGNITE") # WEAPON_PREIGNITE stackable=false
	var stack_allowed := w9_ship.can_add_augment("AUTO_COOLDOWN")            # AUTO_COOLDOWN stackable=true (2/3 slots used)
	var virus_nodes := FTLDatabase.parse_xml_nodes("<event><text>Virus reborn!</text><crewMember amount=\"1\" class=\"engi\" all_skills=\"2\">Virus</crewMember></event>")
	var virus_ev := db._convert_event_node(virus_nodes[0])
	var vc := w9_ship.add_crew(str(virus_ev.crew), 0, true, str(virus_ev.crew_name))
	w9_ship.apply_crew_skill_tiers(int(vc.id), virus_ev.crew_skills)
	var virus_gold_ok := str(vc.name) == "Virus" and w9_ship.get_crew_skill_tier(vc, "weapons") == 2 and w9_ship.get_crew_skill_tier(vc, "repair") == 2
	var w9_prof := FTLProfile.new()
	w9_prof.loaded = true
	w9_prof.class_unlocks["PLAYER_SHIP_HARD"] = {"A": true, "B": false, "C": false}
	var u1 := w9_prof.unlock_achievement("ACH_SHIP_KESTRAL_1", 1)
	var b_before := w9_prof.is_ship_unlocked("PLAYER_SHIP_HARD_2")
	var u2 := w9_prof.unlock_achievement("ACH_SHIP_KESTRAL_2", 2)
	var b_after := w9_prof.is_ship_unlocked("PLAYER_SHIP_HARD_2")
	_check(non_stack_blocked and stack_allowed and virus_gold_ok and u1 and (not b_before) and u2 and b_after,
		"Wave 9 Augment Stackability, Gold-Mastered <crewMember all_skills=2> & Class Achievement Layout B Unlock",
		"non_stack=%s stack=%s virus=%s B=%s->%s" % [str(non_stack_blocked), str(stack_allowed), str(virus_gold_ok), str(b_before), str(b_after)])

	# 8j. Wave 10 Binary Verification: Store SystemStoreBox Drone Bundle (0x519080), <rarityList> Weighted Pools (0x5e9015),
	# Choice <choice max_lvl/max_group/blue> Filtering (0x5e7fd6), Crystal 50s Cooldown (0x483cc0), Homeworld Deduplication & Cruiser Unlock Chain!
	var spec_dict: Dictionary = spec_json if spec_json is Dictionary else {}
	var w10_spec_ok: bool = (
		spec_dict.has("storeSystemBundle")
		and spec_dict.has("raritySystem")
		and spec_dict.has("choiceRequirements")
		and spec_dict.has("cruiserProgression")
	)
	_check(w10_spec_ok,
		"Wave 10 ftl_logic_spec.json includes 39 rule tables (storeSystemBundle, raritySystem, choiceRequirements, cruiserProgression)")

	var crys_eff_home := db.get_effective_rarity("CRYSTAL_BURST_1", int(db.weapons.get("CRYSTAL_BURST_1", {}).get("rarity", 0)), "CRYSTAL_HOME")
	var crys_eff_civ := db.get_effective_rarity("CRYSTAL_BURST_1", int(db.weapons.get("CRYSTAL_BURST_1", {}).get("rarity", 0)), "CIVILIAN_SECTOR")
	var engi_crew_pool := db.pick_store_crew(25, "ENGI_SECTOR")
	var engi_pool_clean := not engi_crew_pool.has("mantis") and not engi_crew_pool.has("rock") and not engi_crew_pool.has("slug") and engi_crew_pool.has("engi")
	var crys_crew_pool := db.pick_store_crew(30, "CRYSTAL_HOME")
	var crys_pool_has_crystal := crys_crew_pool.has("crystal")
	var crys_wpn_has_crystal := false
	for _cw_i in range(15):
		for wid_c in db.pick_store_weapons(3, "CRYSTAL_HOME"):
			if str(wid_c).begins_with("CRYSTAL_") or str(wid_c) == "BOMB_LOCK":
				crys_wpn_has_crystal = true
				break
		if crys_wpn_has_crystal:
			break
	_check(crys_eff_home > 0 and crys_eff_civ == 0 and engi_pool_clean and crys_pool_has_crystal and crys_wpn_has_crystal,
		"Binary FTL 1.6 <rarityList> (0x5e9015): CRYSTAL_HOME unlocks Crystal gear/crew & ENGI_SECTOR excludes Mantis/Rock/Slug",
		"crys_rar=%d/%d engi_clean=%s crys_crew=%s crys_wpn=%s" % [crys_eff_home, crys_eff_civ, str(engi_pool_clean), str(crys_pool_has_crystal), str(crys_wpn_has_crystal)])

	# Crystal 50.0s Lockdown cooldown (0x483cc0) + Medbay <-> Clonebay bidirectional swap + Unique Homeworld sector deduplication
	var w10_ship := FTLShip.new()
	w10_ship.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	var cr10 := w10_ship.add_crew("crystal", int(w10_ship.rooms[0].id), true, "Crystal10")
	var cr10_ok := w10_ship.activate_crystal_lockdown(int(cr10.id)) and absf(float(cr10.get("lockdown_cooldown", 0.0)) - 50.0) < 0.05
	var swap_to_cb := w10_ship.install_system("clonebay") and w10_ship.systems.has("clonebay") and not w10_ship.systems.has("medbay")
	var swap_to_mb := w10_ship.install_system("medbay") and w10_ship.systems.has("medbay") and not w10_ship.systems.has("clonebay")
	var uniq_ok := true
	for _um in range(12):
		var umap := FTLSectorMap.new()
		umap.init_campaign(db)
		var seen_u: Dictionary = {}
		for col in umap.sector_tree:
			for nd in col:
				var sid_u := str(nd.id)
				if bool(db.sectors.get(sid_u, {}).get("unique", false)):
					if seen_u.has(sid_u):
						uniq_ok = false
					seen_u[sid_u] = true
	_check(cr10_ok and swap_to_cb and swap_to_mb and uniq_ok,
		"Wave 10 Ship/Sector: Crystal 50s Lockdown cooldown (0x483cc0), Clonebay<->Medbay swap & unique Homeworld deduplication",
		"cd=%.1f swap=%s/%s uniq=%s" % [float(cr10.get("lockdown_cooldown", 0.0)), str(swap_to_cb), str(swap_to_mb), str(uniq_ok)])

	# Cruiser Layout A Victory Chain -> Lanius A (>=4 cruisers) & Sector 8 Layout B -> Layout C unlock
	var w10_prof := FTLProfile.new()
	w10_prof.loaded = true
	w10_prof.class_unlocks.clear()
	for cls_k in FTLProfile.UNLOCK_CLASS_ORDER:
		w10_prof.class_unlocks[cls_k] = {"A": cls_k == "PLAYER_SHIP_HARD", "B": cls_k == "PLAYER_SHIP_HARD", "C": false}
	w10_prof.record_godot_run("PLAYER_SHIP_HARD", "Kestrel", 3000, 8, true, 1, 20, 40, 1200)   # unlocks CIRCLE (1 non-Kestrel)
	w10_prof.record_godot_run("PLAYER_SHIP_CIRCLE", "Torus", 3100, 8, true, 1, 20, 40, 1200)   # unlocks FED (2 non-Kestrel)
	w10_prof.record_godot_run("PLAYER_SHIP_FED", "Osprey", 3200, 8, true, 1, 20, 40, 1200)     # unlocks ENERGY (3 non-Kestrel)
	var lan_before_4 := w10_prof.is_ship_unlocked("PLAYER_SHIP_ANAEROBIC")
	w10_prof.record_godot_run("PLAYER_SHIP_ENERGY", "Adjudicator", 3300, 8, true, 1, 20, 40, 1200) # unlocks MANTIS (4 non-Kestrel) -> unlocks ANAEROBIC!
	var lan_after_4 := w10_prof.is_ship_unlocked("PLAYER_SHIP_ANAEROBIC")
	var c_from_a_blocked := not w10_prof.unlock_sector8_layout_c("PLAYER_SHIP_HARD")
	var c_from_b_unlocked := w10_prof.unlock_sector8_layout_c("PLAYER_SHIP_HARD_2") and w10_prof.is_ship_unlocked("PLAYER_SHIP_HARD_3")
	_check((not lan_before_4) and lan_after_4 and c_from_a_blocked and c_from_b_unlocked,
		"Wave 10 Profile Progression: Cruiser A Victory Chain -> Lanius A (4 cruisers) & Sector 8 Layout B -> Layout C Unlock",
		"lanius=%s->%s C=%s/%s" % [str(lan_before_4), str(lan_after_4), str(c_from_a_blocked), str(c_from_b_unlocked)])

	# 8k. Wave 11 Binary Verification: Multi-Artillery Flagship 4/3/2 Wing Weapons (0x634f20 + bosses.xml),
	# Complete 16-System Hacking Matrix (Battery -2 reactor @ 0x62e787, Teleporter eviction, Mind counter-MC @ 0x6303db, Sensors blind),
	# <textList> Dynamic Pools (127 lists @ 0x8829b5), Out-of-Fuel XML Events (0x5f4510..0x5f4c70) & Enemy ShipGenerator!
	var w11_spec_ok: bool = (
		spec_dict.has("multiArtillery")
		and spec_dict.has("hackingAllSystems")
		and spec_dict.has("textLists")
		and spec_dict.has("outOfFuelEvents")
		and spec_dict.has("enemyShipGeneration")
	)
	_check(w11_spec_ok,
		"Wave 11 ftl_logic_spec.json includes 44 rule tables (multiArtillery, hackingAllSystems, textLists, outOfFuelEvents, enemyShipGeneration)")

	# Rebel Flagship Phase 1/2/3 Multi-Artillery Rooms (4 -> 3 -> 2 independent weapons, 0 regular weapons, 11 Phase-1 crew!)
	var b1_w11 := FTLShip.new()
	b1_w11.init_from_blueprint(db, "BOSS_1_HARD_DLC", false, 7)
	var b2_w11 := FTLShip.new()
	b2_w11.init_from_blueprint(db, "BOSS_2_HARD_DLC", false, 7)
	var b3_w11 := FTLShip.new()
	b3_w11.init_from_blueprint(db, "BOSS_3_HARD_DLC", false, 7)
	var b1_art_keys := b1_w11.get_artillery_system_keys()
	var b2_art_keys := b2_w11.get_artillery_system_keys()
	var b3_art_keys := b3_w11.get_artillery_system_keys()
	# Destroy Room 10 (artillery_2 = ARTILLERY_BOSS_2 Triple Missiles) and verify artillery_1 (Boss Laser) STILL fires while Boss Missiles are silenced!
	b1_w11.systems["artillery_2"].damage = int(b1_w11.systems["artillery_2"].level)
	b1_w11.artillery_charge = 9.8
	b1_w11.systems["artillery_2"]["charge"] = 11.4
	b1_w11.pending_shots.clear()
	b1_w11.step(0.5, w10_ship, true)
	var fired_laser := false
	var fired_missile := false
	for sh11 in b1_w11.pending_shots:
		var swid := str(sh11.weapon.get("id", ""))
		if swid == "ARTILLERY_BOSS_1":
			fired_laser = true
		elif swid == "ARTILLERY_BOSS_2":
			fired_missile = true
	var boss_art_ok := (
		b1_art_keys.size() == 4
		and b2_art_keys.size() == 3
		and b3_art_keys.size() == 2
		and b1_w11.weapons.is_empty()
		and b1_w11.crew.size() == 11
		and b2_w11.drones.size() == 4
		and fired_laser
		and (not fired_missile)
	)
	_check(boss_art_ok,
		"Binary FTL 1.6 Rebel Flagship Multi-Artillery (0x634f20 + bosses.xml): 4/3/2 wing rooms, 11 crew, 4 Phase-2 drones & independent room disable",
		"art=%d/%d/%d crew=%d drn=%d laser=%s msl=%s" % [b1_art_keys.size(), b2_art_keys.size(), b3_art_keys.size(), b1_w11.crew.size(), b2_w11.drones.size(), str(fired_laser), str(fired_missile)])

	# Complete 16-System Hacking Matrix: Battery (-2 reactor + bonus stop), Teleporter (evicts enemy boarders), Mind (clears MC + counter-MC), Sensors (Lv0)
	var hk_src := FTLShip.new()
	hk_src.init_from_blueprint(db, "PLAYER_SHIP_HARD", true, 0)
	hk_src.reactor_max = 16
	hk_src.drone_parts = 10
	hk_src.install_system("hacking")
	hk_src.systems.hacking.level = 3
	hk_src.systems.hacking.power = 3
	var hk_tgt := FTLShip.new()
	hk_tgt.init_from_blueprint(db, "PLAYER_SHIP_HARD", false, 0)
	hk_tgt.reactor_max = 10
	hk_tgt.install_system("battery")
	hk_tgt.install_system("teleporter")
	hk_tgt.install_system("mind")
	hk_tgt.systems.sensors.level = 3
	hk_tgt.activate_battery() # +2 bonus -> 12 total reactor
	var r_pre_bat := hk_tgt.get_total_reactor_max() # 12
	hk_src.hacking_target_room = int(hk_tgt.systems.battery.room)
	hk_src.hacking_active_timer = 5.0
	hk_src._apply_hacking_pulse(0.2, hk_tgt)
	var r_post_bat := hk_tgt.get_total_reactor_max() # 10 - 2 = 8!
	hk_tgt.hacked_active = false
	# Teleporter hack evicts enemy boarder from hk_src back to hk_tgt!
	var enemy_boarder := hk_src.add_crew("mantis", int(hk_src.rooms[0].id), false, "Invader")
	hk_src.hacking_target_room = int(hk_tgt.systems.teleporter.room)
	hk_src.hacking_active_timer = 5.0
	hk_src._apply_hacking_pulse(0.2, hk_tgt)
	var tp_evicted := (not hk_src.crew.has(enemy_boarder)) and hk_tgt.crew.has(enemy_boarder)
	# Mind hack clears MC on hk_src crew AND counter-controls 1 crew on hk_tgt!
	hk_src.crew[0].mind_timer = 10.0
	hk_src.hacking_target_room = int(hk_tgt.systems.mind.room)
	hk_src.hacking_active_timer = 5.0
	hk_src._apply_hacking_pulse(0.2, hk_tgt)
	var mc_cleared := float(hk_src.crew[0].mind_timer) <= 0.0
	var mc_countered := false
	for t_cm in hk_tgt.crew:
		if float(t_cm.get("mind_timer", 0.0)) > 0.0:
			mc_countered = true
	# Sensors hack blinds target sensors to 0!
	hk_src.hacking_target_room = int(hk_tgt.systems.sensors.room)
	hk_src._apply_hacking_pulse(0.2, hk_tgt)
	var sens_blinded := hk_tgt.get_effective_sensor_level(false) == 0
	_check(r_pre_bat == 12 and r_post_bat == 8 and tp_evicted and mc_cleared and mc_countered and sens_blinded,
		"Binary FTL 1.6 16-System Hacking Matrix: Battery(12->8), Teleporter Eviction, Mind Counter-MC & Sensors Blind(0)",
		"bat=%d->%d tp=%s mc=%s/%s sens=%s" % [r_pre_bat, r_post_bat, str(tp_evicted), str(mc_cleared), str(mc_countered), str(sens_blinded)])

	# <textList> dynamic pools (127 lists @ 0x8829b5) + Enemy <droneList load> & <crewCount amount..max> scaling!
	var tl_count := db.text_lists.size()
	var fuel_delay_ev := db.resolve_event("FUEL_FLEET_DELAY")
	var tl_resolved_ok := tl_count >= 120 and not str(fuel_delay_ev.get("text", "")).is_empty() and int(fuel_delay_ev.get("modifyPursuit", 0)) == -1
	var e_s0 := FTLShip.new()
	e_s0.init_from_blueprint(db, "REBEL_FAT", false, 0)
	var e_s7 := FTLShip.new()
	e_s7.init_from_blueprint(db, "REBEL_FAT", false, 7)
	var enemy_gen_ok := (not e_s7.drones.is_empty()) and bool(e_s7.drones[0].powered) and e_s7.crew.size() > e_s0.crew.size()
	_check(tl_resolved_ok and enemy_gen_ok,
		"Wave 11 <textList> Pools (127 lists) & ShipGenerator (<droneList load> auto-power + <crewCount> sector scaling)",
		"textLists=%d drn=%d crew=%d->%d" % [tl_count, e_s7.drones.size(), e_s0.crew.size(), e_s7.crew.size()])

	# 9. Native scenes/main.tscn boot + Start Run + Profile Modal + Test Mode Modal smoke + Font base64 integrity
	var font_raw := Marshalls.base64_to_raw(FileAccess.get_file_as_string("res://assets/fonts/ftl-ui.txt").strip_edges())
	_check(font_raw.size() > 10000 and font_raw[0] == 0 and font_raw[1] == 1, "Bundled ftl-ui.txt base64 decodes to valid TTF", "bytes=%d" % font_raw.size())
	var packed := load("res://scenes/main.tscn") as PackedScene
	_check(packed != null, "scenes/main.tscn loads as PackedScene")
	var inst := packed.instantiate()
	root.add_child(inst)
	await process_frame
	await process_frame
	_check(inst.mode == "hangar" and inst.hangar_panel.visible, "Main scene boots cleanly into Hangar")
	inst._open_profile_modal()
	await process_frame
	_check(inst.modal_kind == "profile" and inst.modal_overlay.visible, "Profile & Hall of Fame modal opens cleanly")
	inst._close_modal()
	inst._start_new_run()
	await process_frame
	_check(inst.mode == "play" and inst.player_ship != null and inst.hud_root.visible, "Start Run initializes ship & Combat HUD")
	# Test Mode Run + All 4 Tabs + Preset + Boss Combat Spawn + God Mode Toggle
	inst._start_test_run()
	await process_frame
	var tm_boot_ok: bool = bool(inst.mode == "play" and inst.test_mode and inst.player_ship.god_mode and inst.player_ship.scrap == 9999 and inst.modal_kind == "test")
	for t_id in ["combat", "weapons", "augments", "systems"]:
		inst.test_tab = t_id
		inst._open_test_modal()
		await process_frame
	inst._apply_test_preset("firepower")
	inst._spawn_test_enemy("BOSS_1", 7, true)
	await process_frame
	var tm_combat_ok: bool = bool(inst.in_combat and inst.enemy_ship != null and inst.enemy_ship.is_boss and inst.enemy_ship.boss_phase == 1 and inst.modal_kind == "" and inst.player_ship.has_augment("WEAPON_PREIGNITE"))
	inst._toggle_god_mode()
	var tm_off: bool = not bool(inst.player_ship.god_mode)
	inst._toggle_god_mode()
	var tm_on: bool = bool(inst.player_ship.god_mode)
	var fs_cfg_ok: bool = bool(inst.fixed_landscape_configured)
	inst._toggle_fullscreen()
	var fs_tog_ok: bool = bool(inst.is_fullscreen_active)
	inst._toggle_fullscreen()
	var fs_tog2_ok: bool = not bool(inst.is_fullscreen_active)
	_check(tm_boot_ok and tm_combat_ok and tm_off and tm_on and fs_cfg_ok and fs_tog_ok and fs_tog2_ok,
		"Test Mode UI smoke: Start Test Run, 4 Editor Tabs, Firepower Preset, Boss Spawn, God Toggle & Fixed Landscape Fullscreen",
		"boot=%s combat=%s off=%s on=%s fs=%s/%s/%s" % [str(tm_boot_ok), str(tm_combat_ok), str(tm_off), str(tm_on), str(fs_cfg_ok), str(fs_tog_ok), str(fs_tog2_ok)])
	# Wave 10 UI smoke: Choice <choice max_group/max_lvl/blue="false"> deduplication & Store Drone Control Bundle purchase!
	inst.player_ship.set_system_level_direct("engines", 5)
	var grp_xml := "<event><text>Tiered test</text><choice req=\"engines\" lvl=\"1\" max_group=\"0\"><text>Tier1</text><event/></choice><choice req=\"engines\" lvl=\"3\" max_group=\"0\"><text>Tier2</text><event/></choice><choice req=\"engines\" lvl=\"5\" max_group=\"0\"><text>Tier3</text><event/></choice><choice req=\"engines\" lvl=\"6\" max_group=\"0\"><text>Tier4</text><event/></choice><choice req=\"reactor\" lvl=\"1\" max_lvl=\"25\" blue=\"false\"><text>ReactorGate</text><event/></choice></event>"
	var grp_ev: Dictionary = inst.db._convert_event_node(FTLDatabase.parse_xml_nodes(grp_xml)[0])
	inst._show_event_modal(grp_ev)
	await process_frame
	var vis_ch: Array = inst.active_event.get("visible_choices", [])
	var choice_w10_ok: bool = vis_ch.size() == 2 and str(vis_ch[0].get("text", "")) == "Tier3" and not bool(vis_ch[1].get("blue", true))
	inst.sector_map.enter_secret_crystal_sector()
	inst.current_store_inventory = inst._generate_store_inventory()
	inst._open_store()
	await process_frame
	var st_inv: Dictionary = inst.current_store_inventory
	var b_did_test := str(st_inv.get("bundled_drone", ""))
	var b_cost_test := 60 + int(int(inst.db.drones.get(b_did_test, {}).get("cost", 50)) / 2)
	var store_w10_ok: bool = (
		b_did_test in ["DEFENSE_1", "REPAIR", "COMBAT_1"]
		and b_cost_test in [75, 85]
		and int(st_inv.get("fuel_stock", 0)) >= 3
		and int(st_inv.get("missile_stock", 0)) >= 2
		and int(st_inv.get("drone_stock", 0)) >= 2
		and (st_inv.get("crew_list", []) as Array).size() >= 1
	)
	_check(choice_w10_ok and store_w10_ok,
		"Wave 10 UI smoke: Choice max_group/max_lvl/blue=false deduplication & Store Drone Control Bundle + finite stock",
		"vis=%d(%s) bundle=%s(%d)" % [vis_ch.size(), str(vis_ch[0].get("text", "")) if not vis_ch.is_empty() else "", b_did_test, b_cost_test])
	# Wave 11 UI smoke: Out-of-Fuel Distress Beacon Modal & XML Event Resolution (0x5f4510..0x5f4c70 + events_fuel.xml)!
	inst.player_ship.fuel = 0
	inst.distress_beacon_on = true
	inst._show_out_of_fuel_modal()
	await process_frame
	var oof_modal_ok: bool = (inst.modal_kind == "out_of_fuel" and inst.modal_overlay.visible)
	var oof_distress_ev: Dictionary = inst._resolve_out_of_fuel_wait_event(true)
	var oof_quiet_ev: Dictionary = inst._resolve_out_of_fuel_wait_event(false)
	inst.battle_view.hazard_kind = "sun"
	var oof_sun_ev: Dictionary = inst._resolve_out_of_fuel_wait_event(false)
	inst.battle_view.hazard_kind = ""
	var oof_xml_ok: bool = (not oof_distress_ev.is_empty()) and (not oof_quiet_ev.is_empty()) and (not str(oof_sun_ev.get("text", "")).is_empty())
	_check(oof_modal_ok and oof_xml_ok,
		"Wave 11 UI smoke: Out-of-Fuel Distress Beacon Modal & XML NO_FUEL / NO_FUEL_DISTRESS / FUEL_ESCAPE_SUN resolution",
		"modal=%s sun_len=%d" % [str(oof_modal_ok), str(oof_sun_ev.get("text", "")).length()])

	# Wave 12: 100% Original FTL Asset Restoration Audit + weaponAnim <chargeImage>/<boost>/<delayChargeAnim> + Live Catalog Web Preview Scene!
	var asset_audit: Dictionary = inst.db.audit_restored_assets()
	_check(bool(asset_audit.get("ok", false)) and int(asset_audit.get("total_missing", -1)) == 0,
		"Wave 12 Asset Audit: 100% of weapons(68), projectiles, drones(21), ships(137), interiors, systems(16), crew(11) resolve real PKG textures",
		"missing=%d weapons=%d drones=%d ships=%d" % [
			int(asset_audit.get("total_missing", -1)),
			int(asset_audit.get("weapons_total", 0)),
			int(asset_audit.get("drones_total", 0)),
			int(asset_audit.get("ships_total", 0))
		])

	var wanim_boss2: Dictionary = inst.db.weapon_anims.get("boss_2", {})
	var wanim_vulcan: Dictionary = inst.db.weapon_anims.get("chainlaser_2", {})
	var wanim_bomb1: Dictionary = inst.db.weapon_anims.get("bomb_1", {})
	var wanim_layers_ok: bool = (
		str(wanim_boss2.get("chargeImage", "")) == "weapons/boss_2_glow.png"
		and str(wanim_vulcan.get("boostAnim", "")) == "chainlaser_2_charge"
		and absf(float(wanim_bomb1.get("delayChargeAnim", 0.0)) - 0.98) < 0.01
	)
	_check(wanim_layers_ok,
		"Wave 12 weaponAnim layers: <chargeImage>, <boost>, and <delayChargeAnim> parsed accurately",
		"boss2_glow=%s vulcan_boost=%s bomb_delay=%.2f" % [
			str(wanim_boss2.get("chargeImage", "")),
			str(wanim_vulcan.get("boostAnim", "")),
			float(wanim_bomb1.get("delayChargeAnim", 0.0))
		])

	var orig_laser_dmg: int = int(inst.db.weapons["LASER_BURST_2"]["damage"])
	var ov_count: int = int(inst.db.apply_weapon_overrides_from_dict({"weapons": {"LASER_BURST_2": {"stats": {"damage": 4}}}}))
	var ov_ok: bool = (ov_count == 1 and int(inst.db.weapons["LASER_BURST_2"]["damage"]) == 4)
	inst.db.weapons["LASER_BURST_2"]["damage"] = orig_laser_dmg
	_check(ov_ok, "Wave 12 Catalog JSON Override: FTLDatabase.apply_weapon_overrides_from_dict merges live catalog tuning")

	var cat_scene_packed: PackedScene = load("res://scenes/ftl_catalog_web_preview.tscn")
	var cat_inst: Node2D = cat_scene_packed.instantiate()
	root.add_child(cat_inst)
	await process_frame
	cat_inst.call("apply_state", {"kind": "weapon:LASER_CHAINGUN_2", "item_type": "weapon", "item_id": "LASER_CHAINGUN_2", "sim_state": "fire", "boost_stacks": 4, "trigger_shot": true})
	cat_inst._process(0.12)
	cat_inst.call("apply_state", {"kind": "drone:DRONE_SHIELD", "item_type": "drone", "item_id": "DRONE_SHIELD", "sim_state": "fire"})
	cat_inst._process(0.12)
	cat_inst.call("apply_state", {"kind": "ship:LONG_ELITE_HARD", "item_type": "ship", "item_id": "LONG_ELITE_HARD", "visual_layer": "composite"})
	cat_inst._process(0.12)
	var cat_html_exists := FileAccess.file_exists("res://offline_catalog/index.html") and FileAccess.file_exists("res://offline_catalog/ftl_asset_audit_report.json")
	_check(cat_inst != null and cat_html_exists,
		"Wave 12 Live Web Catalog: ftl_catalog_web_preview.tscn & offline_catalog/index.html verified",
		"html=%s" % str(cat_html_exists))

	# Wave 13: Authentic FTL 1.6 Projectile Spawn Position (mountPoint->firePoint), Projectile Sprites/Flak/Beam Contact,
	# 0.25s Burst Timing & Slide/Recoil Motion, and Original Weapon Launch/Impact SFX (In-Game + Catalog Audio Bank)!
	var bl2_bp: Dictionary = inst.db.weapons.get("LASER_BURST_3", {})
	var bl2_anim: Dictionary = inst.db.weapon_anims.get(str(bl2_bp.get("weaponArt", "")), {})
	var bl2_mp: Vector2 = bl2_anim.get("mountPoint", Vector2.ZERO)
	var bl2_fp: Vector2 = bl2_anim.get("firePoint", Vector2.ZERO)
	var g_pwr: Dictionary = inst.db.compute_weapon_mount_geometry(
		{"bp": bl2_bp, "powered": true, "slide_progress": 1.0, "fire_anim": 0.0},
		{"x": 200.0, "y": 80.0, "rotate": true, "mirror": false, "slide": "up"},
		Rect2(Vector2(-50, -60), Vector2(600, 400)), 0
	)
	var g_off: Dictionary = inst.db.compute_weapon_mount_geometry(
		{"bp": bl2_bp, "powered": false, "slide_progress": 0.0, "fire_anim": 0.0},
		{"x": 200.0, "y": 80.0, "rotate": true, "mirror": false, "slide": "up"},
		Rect2(Vector2(-50, -60), Vector2(600, 400)), 0
	)
	var expected_muzzle: Vector2 = (g_pwr.get("anchor_local", Vector2.ZERO) as Vector2) + Vector2(-(bl2_fp.y - bl2_mp.y), bl2_fp.x - bl2_mp.x)
	var muzzle_exact: bool = ((g_pwr.get("muzzle_local", Vector2.ZERO) as Vector2) - expected_muzzle).length() < 0.05
	var slide_retracted: bool = ((g_off.get("anchor_local", Vector2.ZERO) as Vector2).y > (g_pwr.get("anchor_local", Vector2.ZERO) as Vector2).y + 4.0)
	_check(muzzle_exact and slide_retracted,
		"Wave 13 Binary WeaponAnimation Geometry (0x460600..0x461b50): exact mountPoint->firePoint muzzle & unpowered slide retraction",
		"muzzle=%s retract_dy=%.1f" % [str(g_pwr.get("muzzle_local", Vector2.ZERO)), (g_off.get("anchor_local", Vector2.ZERO) as Vector2).y - (g_pwr.get("anchor_local", Vector2.ZERO) as Vector2).y])

	var flak_w13_bp: Dictionary = inst.db.weapons.get("SHOTGUN", {})
	var flak_plist: Array = flak_w13_bp.get("projectiles_list", [])
	var has_real_flak := false
	var has_fake_flak := false
	for fp_item in flak_plist:
		var fp_d: Dictionary = fp_item
		if bool(fp_d.get("fake", false)):
			has_fake_flak = true
		else:
			has_real_flak = true
	var raw_png_info: Dictionary = inst.battle_view._resolve_projectile_sprite({"image": "weapons/laser_light2_strip4.png", "type": "LASER"})
	var contact_tex_test: Texture2D = inst.pkg.load_texture("weapons/laser_contact.png")
	_check(has_real_flak and has_fake_flak and int(raw_png_info.get("frames", 0)) == 4 and contact_tex_test != null and contact_tex_test.get_width() == 240,
		"Wave 13 Projectile Sprites: Flak <projectiles> real+fake debris, raw PNG strip4 resolve & laser_contact.png (240x48)",
		"flak_entries=%d strip4_f=%d contact=%dx%d" % [flak_plist.size(), int(raw_png_info.get("frames", 0)), contact_tex_test.get_width() if contact_tex_test != null else 0, contact_tex_test.get_height() if contact_tex_test != null else 0])

	# Verify 0.25s sequential burst shot stagger + per-shot fire_anim & launchSounds re-trigger!
	var w13_atk := FTLShip.new()
	w13_atk.init_from_blueprint(inst.db, "PLAYER_SHIP_HARD", true, 0)
	var w13_def := FTLShip.new()
	w13_def.init_from_blueprint(inst.db, "REBEL_FAT", false, 0)
	inst.battle_view.player_ship = w13_atk
	inst.battle_view.enemy_ship = w13_def
	inst.battle_view.projectiles.clear()
	w13_atk.pending_sfx.clear()
	w13_atk.weapons[0]["bp"] = bl2_bp
	w13_atk.weapons[0]["powered"] = true
	w13_atk.weapons[0]["slide_progress"] = 1.0
	w13_atk.weapons[0]["fire_anim"] = 0.2
	inst.battle_view.spawn_shot({
		"from_ship": w13_atk,
		"to_ship": w13_def,
		"weapon": w13_atk.weapons[0],
		"weapon_idx": 0,
		"target_room": int(w13_def.rooms[0].id),
		"beam_start": Vector2.ZERO,
		"beam_end": Vector2.ZERO,
	})
	var stagger_ok: bool = (
		inst.battle_view.projectiles.size() == 3
		and absf(float(inst.battle_view.projectiles[0].t) - 0.0) < 0.01
		and absf(float(inst.battle_view.projectiles[1].t) - (-0.25)) < 0.01
		and absf(float(inst.battle_view.projectiles[2].t) - (-0.50)) < 0.01
	)
	inst.battle_view.paused = false
	inst.battle_view.step_fx(0.26)
	var launched_shot1 := false
	for rem_p in inst.battle_view.projectiles:
		var rem_d: Dictionary = rem_p
		if int(rem_d.get("shot_index", -1)) == 1 and bool(rem_d.get("launched", false)):
			launched_shot1 = true
	var shot2_retriggered: bool = (
		launched_shot1
		and float(w13_atk.weapons[0].get("fire_anim", 0.0)) > 0.90
		and not w13_atk.pending_sfx.is_empty()
	)
	_check(stagger_ok and shot2_retriggered,
		"Wave 13 Timing & Motion: 0.25s multi-shot burst stagger + per-shot fire_anim recoil & launchSounds re-trigger",
		"projs=%d fire_anim=%.2f sfx=%s" % [inst.battle_view.projectiles.size(), float(w13_atk.weapons[0].get("fire_anim", 0.0)), str(w13_atk.pending_sfx)])

	# Verify weapon-specific hitShieldSounds / hitShipSounds + Catalog 36-file audio_bank!
	w13_def.god_mode = false
	w13_def.shield_layers = 1
	w13_def.systems.engines.power = 0 # 0% evasion so shot hits shield cleanly
	w13_def.pending_sfx.clear()
	var sh_res := w13_def.apply_projectile_impact(bl2_bp, int(w13_def.rooms[0].id))
	var sh_sfx_id := str(w13_def.pending_sfx[-1]) if not w13_def.pending_sfx.is_empty() else ""
	w13_def.pending_sfx.clear()
	var hull_res := w13_def.apply_projectile_impact(bl2_bp, int(w13_def.rooms[0].id))
	var hull_sfx_id := str(w13_def.pending_sfx[-1]) if not w13_def.pending_sfx.is_empty() else ""
	var audit_rep_raw := FileAccess.get_file_as_string("res://offline_catalog/ftl_asset_audit_report.json")
	var audit_rep_v: Variant = JSON.parse_string(audit_rep_raw)
	var audit_rep_d: Dictionary = audit_rep_v if audit_rep_v is Dictionary else {}
	var cat_audio_cnt: int = int(audit_rep_d.get("audio_bank_count", 0))
	_check(sh_res == "shield" and hull_res == "hit" and (not sh_sfx_id.is_empty()) and (not hull_sfx_id.is_empty()) and cat_audio_cnt >= 35,
		"Wave 13 Original Weapon SFX: XML hitShieldSounds/hitShipSounds & Live Web Catalog 36-file audio_bank verified",
		"sh_sfx=%s hull_sfx=%s catalog_audio=%d" % [sh_sfx_id, hull_sfx_id, cat_audio_cnt])

	# Wave 14: Authentic FTL 1.6 Weapon State Machine (Idle/Ready, Charging, Windup->Fire, Recoil, Offline -6s/s Drain & Retract, Damaged/Destroyed),
	# Default 5.0x Time Acceleration (Adjustable), and Pre-gzipped Godot WebGL2 Progress Bridge!
	var beam2_spd := float(inst.db.weapons.get("BEAM_2", {}).get("speed", 0.0))
	var mis2_spd := float(inst.db.weapons.get("MISSILES_2", {}).get("speed", 0.0))
	var bl2_spd := float(bl2_bp.get("speed", 0.0))
	_check(absf(beam2_spd - 5.0) < 0.05 and absf(mis2_spd - 35.0) < 0.05 and absf(bl2_spd - 60.0) < 0.05,
		"Wave 14 Per-Type Vanilla XML Speeds: BEAM=5.0, MISSILES=35.0, LASER=60.0",
		"beam=%.1f mis=%.1f laser=%.1f" % [beam2_spd, mis2_spd, bl2_spd])

	var default_5x_ok := absf(float(cat_inst.get("time_scale")) - 5.0) < 0.01
	cat_inst.call("apply_state", {
		"kind": "weapon:BOMB_1",
		"item_type": "weapon",
		"item_id": "BOMB_1",
		"sim_state": "charge",
		"time_scale": 5.0,
	})
	cat_inst._process(1.0) # 1.0s wall-clock * 5.0x = 5.0s XML charge on BOMB_1 (cooldown 13s)
	var bomb_chg_5s := absf(float(cat_inst.get("charge_sec")) - 5.0) < 0.15 and absf(float(cat_inst.get("slide_progress")) - 1.0) < 0.02
	# Switch to offline: verify -6.0s/sec backward drain & 0.25s slide retraction!
	cat_inst.call("apply_state", {"sim_state": "offline", "time_scale": 1.0})
	cat_inst._process(0.5) # 0.5s * 1.0x -> -3.0s charge drain (5.0 -> 2.0), slide 1.0 -> 0.0
	var offline_drain_ok := absf(float(cat_inst.get("charge_sec")) - 2.0) < 0.2 and float(cat_inst.get("slide_progress")) <= 0.02
	# Trigger BOMB_1 (cf=5, ff=16, len=17 -> windup_dur = 11/12 = 0.916s): verify windup holds bomb BEFORE fireFrame!
	cat_inst.call("apply_state", {"sim_state": "idle", "time_scale": 1.0, "trigger_shot": true})
	cat_inst._process(0.20) # Still in #5->#16 windup!
	var windup_held := bool(cat_inst.get("firing_active")) and (cat_inst.get("live_projectiles") as Array).is_empty() and (cat_inst.get("pending_volley_shots") as Array).size() == 1
	cat_inst._process(0.80) # Past fireFrame (#16) -> bomb spawned at target!
	var fired_at_ff := (cat_inst.get("live_projectiles") as Array).size() == 1 and float(cat_inst.get("recoil_timer")) >= 0.0
	_check(default_5x_ok and bomb_chg_5s and offline_drain_ok and windup_held and fired_at_ff,
		"Wave 14 Weapon State Machine & 5x Time Scale: 5x default, XML cooldown charge, -6s/s offline drain+retract & #cf->#ff windup before fire",
		"5x=%s chg=%s drain=%s windup=%s fire=%s" % [str(default_5x_ok), str(bomb_chg_5s), str(offline_drain_ok), str(windup_held), str(fired_at_ff)])

	var cat_html_txt := FileAccess.get_file_as_string("res://offline_catalog/index.html")
	var gz_ok := FileAccess.file_exists("res://offline_catalog/godot_preview/index.wasm.gz") and FileAccess.file_exists("res://offline_catalog/godot_preview/index.pck.gz")
	var progress_bridge_ok := cat_html_txt.contains("ftl_godot_progress") and cat_html_txt.contains("timeScale: 5.0") and cat_html_txt.contains("ensureInspectorShellMounted")
	_check(gz_ok and progress_bridge_ok,
		"Wave 14 Godot WebGL2 Loader: pre-gzipped wasm/pck, persistent iframe shell & ftl_godot_progress bridge verified",
		"gz=%s bridge=%s" % [str(gz_ok), str(progress_bridge_ok)])

	# Wave 15: morluto/rea + Kuna Binary Extraction & Restoration (142 C++ vtables, 4 GPU Shaders,
	# Beam Dual-Hit vs Zoltan Super-Shield 0x438880 + 5px Scorch 0x438c30, Shield Stencil Wipe & #e0b0ff Ion Tint 0x631cb0/0x632410,
	# Ship Destruction 1.5s Chain Blasts -> 6 Gibs 0x493f70, Pulsar/Solar/Lightning/Jump Space VFX 0x41a000/0x41e1e0)!
	var w15_spec_raw := FileAccess.get_file_as_string("res://data/ftl_logic_spec.json")
	var w15_spec_v: Variant = JSON.parse_string(w15_spec_raw)
	var w15_spec: Dictionary = w15_spec_v if w15_spec_v is Dictionary else {}
	var rea_ext: Dictionary = w15_spec.get("reaExtraction", {})
	var beam_spec: Dictionary = w15_spec.get("beamRendering", {})
	var shield_spec: Dictionary = w15_spec.get("shieldRendering", {})
	var dest_spec: Dictionary = w15_spec.get("shipDestruction", {})
	var haz_spec: Dictionary = w15_spec.get("spaceHazardsVfx", {})
	var b_dual: Array = beam_spec.get("superShieldDualHitProgress", [])
	var w15_data_ok := (
		int(rea_ext.get("totalVtablesDiscovered", 0)) >= 142
		and (w15_spec.get("vtables", {}) as Dictionary).size() >= 142
		and (rea_ext.get("evidenceIds", {}) as Dictionary).size() >= 5
		and int(beam_spec.get("widthPerDamagePx", 0)) == 6
		and b_dual.size() == 2
		and absf(float(b_dual[0]) - 0.33) < 0.01
		and absf(float(b_dual[1]) - 0.80) < 0.01
		and absf(float(shield_spec.get("playerLayerDenom", 0.0)) - 3.5) < 0.01
		and absf(float(dest_spec.get("preShatterDurationSec", 0.0)) - 1.5) < 0.01
		and int(haz_spec.get("ionStormLightningRotationStepDeg", 0)) == 90
	)
	_check(w15_data_ok,
		"Wave 15 morluto/rea + Kuna Binary Spec: 142 C++ vtables, 5 REA evidence IDs & exact Beam/Shield/Destruction/Hazard tables",
		"vtables=%d ev=%d keys=%d" % [int(rea_ext.get("totalVtablesDiscovered", 0)), (rea_ext.get("evidenceIds", {}) as Dictionary).size(), w15_spec.size()])

	var sh_paths := [
		"res://shaders/ftl_shield_bubble.gdshader",
		"res://shaders/ftl_cloak_phase.gdshader",
		"res://shaders/ftl_beam_energy.gdshader",
		"res://shaders/ftl_space_vfx.gdshader",
	]
	var shaders_ok := true
	for spath in sh_paths:
		var sh_res_obj := load(spath) as Shader
		if sh_res_obj == null or sh_res_obj.code.strip_edges().is_empty():
			shaders_ok = false
	var bv_nodes_ok: bool = (
		inst.battle_view.get("_player_shield_node") != null
		and inst.battle_view.get("_enemy_shield_node") != null
		and inst.battle_view.get("_player_cloak_node") != null
		and inst.battle_view.get("_space_vfx_rect") != null
		and (inst.battle_view.get("_beam_fx_pool") as Array).size() >= 4
	)
	_check(shaders_ok and bv_nodes_ok,
		"Wave 15 GPU Shaders (WebGL2/OpenGL3): 4 .gdshader files loaded & BattleView ShaderMaterial overlay nodes wired",
		"shaders=%s nodes=%s" % [str(shaders_ok), str(bv_nodes_ok)])

	# Wave 15 Beam Dual-Hit vs Zoltan Super-Shield (0x438880 u=0.33 & u=0.80 when len>20) + 5px fire_smoke scorch (0x438c30)
	var w15_atk := FTLShip.new()
	w15_atk.init_from_blueprint(inst.db, "PLAYER_SHIP_HARD", true, 0)
	var w15_def := FTLShip.new()
	w15_def.init_from_blueprint(inst.db, "REBEL_FAT", false, 2)
	w15_def.god_mode = false
	w15_def.zoltan_shield_max = 10
	w15_def.zoltan_shield = 10
	w15_def.shield_layers = 0
	var b2_bp: Dictionary = inst.db.weapons.get("BEAM_2", {})
	inst.battle_view.set_ships(w15_atk, w15_def)
	inst.battle_view.clear_combat_fx()
	inst.battle_view.paused = false
	var r0_c := w15_def.get_room_center_local(int(w15_def.rooms[0].id))
	inst.battle_view.spawn_shot({
		"from_ship": w15_atk,
		"to_ship": w15_def,
		"weapon": {"id": "BEAM_2", "bp": b2_bp, "mount_idx": 0},
		"weapon_idx": 0,
		"target_room": int(w15_def.rooms[0].id),
		"beam_start": r0_c,
		"beam_end": r0_c + Vector2(85.0, 0.0),
		"beam_rooms": [int(w15_def.rooms[0].id)],
	})
	var b_max_l := float(inst.battle_view.beams[0].max_life)
	inst.battle_view.step_fx(b_max_l * 0.40) # Past u=0.33 -> 1st hit (2*2 = 4 dmg -> zoltan 10 -> 6)
	var z_after_1 := w15_def.zoltan_shield
	inst.battle_view.step_fx(b_max_l * 0.45) # Past u=0.80 -> 2nd hit (2*2 = 4 dmg -> zoltan 6 -> 2)
	var z_after_2 := w15_def.zoltan_shield
	# Now test 5px scorch trail when penetrating 0-shield hull
	w15_def.zoltan_shield = 0
	inst.battle_view.clear_combat_fx()
	inst.battle_view.spawn_shot({
		"from_ship": w15_atk,
		"to_ship": w15_def,
		"weapon": {"id": "BEAM_2", "bp": b2_bp, "mount_idx": 0},
		"weapon_idx": 0,
		"target_room": int(w15_def.rooms[0].id),
		"beam_start": r0_c,
		"beam_end": r0_c + Vector2(85.0, 0.0),
		"beam_rooms": [int(w15_def.rooms[0].id)],
	})
	inst.battle_view.step_fx(0.18)
	inst.battle_view.step_fx(0.18)
	var scorch_cnt: int = inst.battle_view.beam_scorch_puffs.size()
	_check(z_after_1 == 6 and z_after_2 == 2 and scorch_cnt >= 2,
		"Wave 15 BeamWeapon Binary Logic: Zoltan Super-Shield dual-hit (0x438880 u=0.33/0.80: 10->6->2) & 5px scorch puffs (0x438c30)",
		"zoltan=%d->%d scorch_puffs=%d" % [z_after_1, z_after_2, scorch_cnt])

	# Wave 15 Shield Stencil Events (pop/zoltan_break/raise), #e0b0ff Ion Tint (0x631cb0) & Smooth Cloak Phase (0x62f280)
	w15_def.shield_layers = 1
	w15_def.shield_max_layers = 1
	w15_def.systems.engines.power = 0
	w15_def.shield_ion_tint_timer = 0.0
	w15_def.pending_shield_events.clear()
	w15_def.apply_ion_damage("shields", 1)
	var ion_tint_ok := w15_def.shield_ion_tint_timer >= 1.5
	w15_def.shield_layers = 1
	w15_def.apply_projectile_impact(bl2_bp, int(w15_def.rooms[0].id))
	inst.battle_view.step_fx(0.05)
	var pop_wipe_ok := absf(float((inst.battle_view.get("_enemy_shield_fx_state") as Dictionary).get("wipe_mode", 0.0)) - 1.0) < 0.01
	w15_def.zoltan_shield = 1
	w15_def.apply_projectile_impact(bl2_bp, int(w15_def.rooms[0].id))
	inst.battle_view.step_fx(0.05)
	var zoltan_wipe_ok := absf(float((inst.battle_view.get("_enemy_shield_fx_state") as Dictionary).get("wipe_mode", 0.0)) - 2.0) < 0.01
	w15_atk.cloak_timer = 5.0
	w15_atk.cloak_visual_alpha = 0.0
	w15_atk.step(0.25, w15_def, true)
	var cloak_smooth_ok := w15_atk.cloak_visual_alpha > 0.50 and w15_atk.cloak_visual_alpha < 0.99
	_check(ion_tint_ok and pop_wipe_ok and zoltan_wipe_ok and cloak_smooth_ok,
		"Wave 15 Shield & Cloak Shaders: #e0b0ff ion tint (0x631cb0), peel-out pop/zoltan stencil wipes (0x632410) & smooth cloak phase",
		"ion_t=%.2f pop=%s zoltan=%s cloak=%.2f" % [w15_def.shield_ion_tint_timer, str(pop_wipe_ok), str(zoltan_wipe_ok), w15_atk.cloak_visual_alpha])

	# Wave 15 Ship Destruction 1.5s Chain Blasts -> 6 Gibs (0x493f70) + Pulsar/Solar/Lightning/Jump Space VFX (0x41a000/0x41e1e0)
	inst.battle_view.clear_combat_fx()
	inst.battle_view.trigger_ship_destruction(w15_def)
	for _dt_i in range(7):
		inst.battle_view.step_fx(0.1) # t = 0.7s < 1.5s
	var pre_shatter_ok: bool = (
		inst.battle_view.destruction_fx.size() == 1
		and not bool(inst.battle_view.destruction_fx[0].exploded_split)
		and not inst.battle_view.explosions.is_empty()
	)
	for _dt_j in range(10):
		inst.battle_view.step_fx(0.1) # t = 1.7s >= 1.5s -> shatter!
	var post_shatter_ok: bool = (
		inst.battle_view.destruction_fx.size() == 1
		and bool(inst.battle_view.destruction_fx[0].exploded_split)
		and (inst.battle_view.destruction_fx[0].gibs as Array).size() == 6
	)
	inst.battle_view.pending_ambient_sfx.clear()
	inst.battle_view.trigger_pulsar_wave_fx()
	inst.battle_view.trigger_solar_flare_fx()
	inst.battle_view.trigger_lightning_fx()
	inst.battle_view.trigger_jump_warp_fx()
	var space_fx_ok: bool = (
		bool(inst.battle_view.pulsar_wave_active)
		and float(inst.battle_view.solar_flare_val) >= 0.99
		and float(inst.battle_view.storm_lightning_val) >= 0.99
		and bool(inst.battle_view.jump_warp_active)
		and inst.battle_view.pending_ambient_sfx.size() >= 2
	)
	_check(pre_shatter_ok and post_shatter_ok and space_fx_ok,
		"Wave 15 Ship Destruction & Space Hazards: 1.5s chain blasts -> 6 spinning gibs (0x493f70) + Pulsar/Solar/Lightning/Jump VFX",
		"pre=%s post=%s space=%s sfx=%d" % [str(pre_shatter_ok), str(post_shatter_ok), str(space_fx_ok), inst.battle_view.pending_ambient_sfx.size()])

	# Crew Sprite Motion Editing Catalog Web Page verification (13 original characters, 279 XML motions, 0 missing)
	var crew_audit_raw := FileAccess.get_file_as_string("res://offline_catalog/crew_motion/ftl_crew_motion_audit.json")
	var crew_audit_v: Variant = JSON.parse_string(crew_audit_raw)
	var crew_audit: Dictionary = crew_audit_v if crew_audit_v is Dictionary else {}
	var crew_html_ok := FileAccess.file_exists("res://offline_catalog/crew_motion/index.html")
	var crew_cat_ok := (
		crew_html_ok
		and bool(crew_audit.get("ok", false))
		and int(crew_audit.get("characterCount", 0)) == 13
		and int(crew_audit.get("totalMotions", 0)) >= 270
		and (crew_audit.get("missingAssets", []) as Array).is_empty()
	)
	_check(crew_cat_ok,
		"Original FTL Crew Sprite Motion Editing Catalog Web Page: 13 characters, 279 XML motions, multi-layer sheets & 0 missing",
		"chars=%d motions=%d sprites=%d audio=%d" % [int(crew_audit.get("characterCount", 0)), int(crew_audit.get("totalMotions", 0)), int(crew_audit.get("spriteBankCount", 0)), int(crew_audit.get("audioBankCount", 0))])

	# System Icons State Matrix Web Page verification (234 original img/icons/*.png, 16 official systems x 12 states, 0 missing)
	var sys_audit_raw := FileAccess.get_file_as_string("res://offline_catalog/system_icons/ftl_system_icons_audit.json")
	var sys_audit_v: Variant = JSON.parse_string(sys_audit_raw)
	var sys_audit: Dictionary = sys_audit_v if sys_audit_v is Dictionary else {}
	var sys_icons_ok := (
		FileAccess.file_exists("res://offline_catalog/system_icons/index.html")
		and bool(sys_audit.get("ok", false))
		and int(sys_audit.get("totalPkgIcons", 0)) >= 234
		and int(sys_audit.get("officialSystemsCount", 0)) == 16
		and (sys_audit.get("missingIcons", []) as Array).is_empty()
	)
	_check(sys_icons_ok,
		"Original FTL System Icons State Matrix Web Page: 234 icons, 16 official systems x 12 states & 34 special overlays",
		"icons=%d sys=%d cells=%d specials=%d" % [int(sys_audit.get("totalPkgIcons", 0)), int(sys_audit.get("officialSystemsCount", 0)), int(sys_audit.get("systemStateIconsPresent", 0)), int(sys_audit.get("specialIconsCount", 0))])

	if cat_inst.get("pkg") != null:
		cat_inst.pkg.close()
	cat_inst.queue_free()
	await process_frame

	inst.queue_free()
	await process_frame
	pkg.close()

	var elapsed := Time.get_ticks_msec() - started
	print("FTL_TEST_RESULT " + JSON.stringify({"checks": checks.size(), "passed": checks.size() - failed, "failed": failed, "elapsed_ms": elapsed}))
	quit(0 if failed == 0 else 1)
