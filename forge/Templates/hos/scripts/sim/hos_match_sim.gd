class_name HosMatchSim
extends RefCounted

## Pure headless 20Hz deterministic MOBA simulation core (no Node3D dependency).
## Implements HotS 2.57.1.98785 match clock, team XP, 7 talent tiers, 4% scaling,
## minions/catapults, structures/fountains/cores, merc camps, shrine objective, and 5v5 utility bots.

signal match_event(event_type: String, payload: Dictionary)

var catalog: HosCatalog
var rules: Dictionary
var bg: Dictionary
var dt: float = 0.05

var match_time: float = 0.0
var tick_count: int = 0
var gates_open: bool = false
var game_over: bool = false
var winner_team: int = -1

var scaling_ticks: int = 0
var next_scaling_time: float = 60.0
var next_wave_time: float = 35.0
var next_trickle_time: float = 36.0
var wave_counter: int = 0

var team_xp: Array[float] = [0.0, 0.0]
var team_level: Array[int] = [1, 1]
var team_combined_level: Array[float] = [1.0, 1.0]
var team_kills: Array[int] = [0, 0]
var team_forts_destroyed_by: Array[int] = [0, 0]
var team_keeps_destroyed_by: Array[int] = [0, 0]
var lane_fort_down: Dictionary = { "0_top": false, "0_bot": false, "1_top": false, "1_bot": false }
var lane_keep_down: Dictionary = { "0_top": false, "0_bot": false, "1_top": false, "1_bot": false }

var heroes: Array[Dictionary] = []
var structures: Array[Dictionary] = []
var minions: Array[Dictionary] = []
var projectiles: Array[Dictionary] = []
var regen_globes: Array[Dictionary] = []
var merc_camps: Array[Dictionary] = []
var pings: Array[Dictionary] = []
var objective: Dictionary = {}

var _next_entity_id: int = 100
var _event_log: Array[Dictionary] = []


func _init(p_catalog: HosCatalog = null) -> void:
	catalog = p_catalog if p_catalog != null else HosCatalog.load_default()
	rules = catalog.rules
	bg = catalog.battleground
	dt = float(rules.get("simulation", {}).get("dt", 0.05))
	reset_match()


func reset_match(player_hero_id: String = "arcanist") -> void:
	match_time = 0.0
	tick_count = 0
	gates_open = false
	game_over = false
	winner_team = -1

	var timers: Dictionary = rules.get("timers", {})
	scaling_ticks = 0
	next_scaling_time = float(timers.get("scalingInterval", 60.0))
	next_wave_time = float(timers.get("openGatesDelay", 35.0))
	next_trickle_time = float(timers.get("xpTrickleStartDelay", 35.0)) + float(timers.get("xpTricklePeriod", 1.0))
	wave_counter = 0

	team_xp = [0.0, 0.0]
	team_level = [1, 1]
	team_combined_level = [1.0, 1.0]
	team_kills = [0, 0]
	team_forts_destroyed_by = [0, 0]
	team_keeps_destroyed_by = [0, 0]
	lane_fort_down = { "0_top": false, "0_bot": false, "1_top": false, "1_bot": false }
	lane_keep_down = { "0_top": false, "0_bot": false, "1_top": false, "1_bot": false }

	heroes.clear()
	structures.clear()
	minions.clear()
	projectiles.clear()
	regen_globes.clear()
	merc_camps.clear()
	pings.clear()
	_event_log.clear()
	_next_entity_id = 100

	_init_structures()
	_init_merc_camps()
	_init_objective()
	_init_heroes(player_hero_id)
	_emit("match_reset", { "player_hero_id": player_hero_id })


func _emit(ev_type: String, payload: Dictionary) -> void:
	var rec := { "t": match_time, "type": ev_type, "data": payload }
	_event_log.append(rec)
	if _event_log.size() > 256:
		_event_log.pop_front()
	match_event.emit(ev_type, payload)


func _init_structures() -> void:
	var tmpls: Dictionary = bg.get("structureTemplates", {})
	for s in bg.get("structures", []):
		var kind := str(s.get("kind", "tower_l2"))
		var t: Dictionary = tmpls.get(kind, {})
		var st := {
			"id": str(s.get("id", "")),
			"team": int(s.get("team", 0)),
			"lane": str(s.get("lane", "mid")),
			"kind": kind,
			"pos": Vector2(float(s.get("x", 0.0)), float(s.get("z", 0.0))),
			"hp": float(t.get("hp", 5000.0)),
			"max_hp": float(t.get("hp", 5000.0)),
			"shield": float(t.get("shield", 0.0)),
			"max_shield": float(t.get("shield", 0.0)),
			"shield_regen": float(t.get("shieldRegen", 0.0)),
			"shield_delay": float(t.get("shieldDelay", 8.0)),
			"last_damaged_at": -99.0,
			"radius": float(t.get("radius", 1.5)),
			"range": float(t.get("range", 8.0)),
			"damage": float(t.get("damage", 120.0)),
			"period": float(t.get("period", 1.0)),
			"attack_cd": 0.0,
			"xp": float(t.get("xp", 0.0)),
			"is_fountain": bool(t.get("isFountain", false)),
			"trickle_bonus": bool(t.get("trickleBonus", false)),
			"alive": true,
		}
		structures.append(st)


func _init_merc_camps() -> void:
	var init_delay := float(rules.get("timers", {}).get("mercInitialSpawnDelay", 30.0))
	var gates_delay := float(rules.get("timers", {}).get("openGatesDelay", 35.0))
	for mc in bg.get("mercCamps", []):
		merc_camps.append({
			"id": str(mc.get("id", "")),
			"kind": str(mc.get("kind", "siege")),
			"lane": str(mc.get("lane", "top")),
			"pos": Vector2(float(mc.get("x", 0.0)), float(mc.get("z", 0.0))),
			"state": "waiting",
			"spawn_at": gates_delay + init_delay,
			"respawn": float(mc.get("respawn", 150.0)),
			"defender_hp": float(mc.get("defenderHp", 3000.0)) * float(mc.get("defenderCount", 2)),
			"defender_max_hp": float(mc.get("defenderHp", 3000.0)) * float(mc.get("defenderCount", 2)),
			"defender_xp": float(mc.get("defenderXp", 140.0)) * float(mc.get("defenderCount", 2)),
			"laner_hp": float(mc.get("lanerHp", 1800.0)),
			"laner_damage": float(mc.get("lanerDamage", 85.0)),
			"laner_range": float(mc.get("lanerRange", 7.5)),
			"laner_count": int(mc.get("defenderCount", 2)),
		})


func _init_objective() -> void:
	var obj: Dictionary = bg.get("objective", {})
	var first_t := float(obj.get("firstTriggerTime", 90.0))
	var prev_d := float(obj.get("previewDelay", 30.0))
	objective = {
		"id": str(obj.get("id", "center_shrine")),
		"name": str(obj.get("name", "Nexus Shrine")),
		"pos": Vector2(float(obj.get("x", 0.0)), float(obj.get("z", 0.0))),
		"capture_radius": float(obj.get("captureRadius", 5.5)),
		"capture_duration": float(obj.get("captureDuration", 12.0)),
		"preview_delay": prev_d,
		"cooldown": float(obj.get("cooldown", 120.0)),
		"state": "idle", # idle -> preview -> active -> cooldown
		"next_preview_at": maxf(35.0, first_t - prev_d),
		"active_at": first_t,
		"progress": [0.0, 0.0],
		"activations": 0,
		"boss_cfg": obj.get("bossPusher", {}).duplicate(true),
	}


func _init_heroes(player_hero_id: String) -> void:
	var order_roster: Array[String] = ["vanguard", "ravager", "shadowblade", "arcanist", "luminary"]
	if catalog.heroes_by_id.has(player_hero_id) and not order_roster.has(player_hero_id):
		order_roster[0] = player_hero_id
	elif catalog.heroes_by_id.has(player_hero_id):
		var idx := order_roster.find(player_hero_id)
		var tmp := order_roster[0]
		order_roster[0] = order_roster[idx]
		order_roster[idx] = tmp
	var chaos_roster: Array[String] = ["vanguard", "ravager", "shadowblade", "arcanist", "aegis"]

	var rosters := [order_roster, chaos_roster]
	var lanes := ["top", "bot", "top", "bot", "top"]
	for team in range(2):
		var sp: Dictionary = bg.get("spawns", {}).get(str(team), { "x": -64.0 if team == 0 else 64.0, "z": 0.0 })
		var base_sp := Vector2(float(sp.get("x", 0.0)), float(sp.get("z", 0.0)))
		for slot in range(5):
			var hid: String = rosters[team][slot]
			var rt := catalog.clone_hero_runtime(hid)
			var offset := Vector2(0.0, (float(slot) - 2.0) * 2.4)
			var h := {
				"uid": team * 5 + slot,
				"hero_id": hid,
				"name": str(rt.get("name", hid)),
				"role": str(rt.get("role", "RangedAssassin")),
				"color": str(rt.get("color", "#ffffff")),
				"team": team,
				"slot": slot,
				"is_player": (team == 0 and slot == 0),
				"assigned_lane": lanes[slot],
				"runtime": rt,
				"pos": base_sp + offset,
				"spawn_pos": base_sp + offset,
				"move_target": base_sp + offset,
				"attack_target_id": -1,
				"alive": true,
				"respawn_timer": 0.0,
				"hp": float(rt.get("hp", 1500.0)),
				"max_hp": float(rt.get("hp", 1500.0)),
				"shield": 0.0,
				"energy": float(rt.get("energy", 500.0)),
				"max_energy": float(rt.get("energy", 500.0)),
				"attack_cd": 0.0,
				"ability_cds": { "Q": 0.0, "W": 0.0, "E": 0.0, "R": 0.0 },
				"heroic_unlocked": false,
				"picked_talents": {}, # tier(int) -> talent_id(String)
				"quest_stacks": {},
				"mounted": false,
				"mount_casting": 0.0,
				"mount_cd": 0.0,
				"hearth_casting": 0.0,
				"fountain_cd": 0.0,
				"fountain_hot_timer": 0.0,
				"fountain_hot_accum": 0.0,
				"globe_hot_timer": 0.0,
				"globe_hot_accum": 0.0,
				"buffs": [], # { "kind": "cc"|"def"|"armor", "flag": int, "amount": float, "rem": float }
				"kills": 0,
				"deaths": 0,
				"assists": 0,
				"hero_damage": 0.0,
				"siege_damage": 0.0,
				"healing_done": 0.0,
				"xp_contributed": 0.0,
				"recent_attackers": {}, # hero_uid -> last_hit_time
				"teleport_rev": 0,
				"damage_history": [], # [{ t, source_name, kind, amount }] (last 9.9s, max 30)
				"last_death_recap": [],
			}
			_recalc_hero_stats(h, true)
			heroes.append(h)


func _recalc_hero_stats(h: Dictionary, heal_to_full: bool = false) -> void:
	var rt: Dictionary = h["runtime"]
	var lvl: int = team_level[int(h["team"])]
	var prev_max := float(h["max_hp"])
	var new_max := HosCatalog.scale_value(float(rt.get("hp", 1500.0)), float(rt.get("hpScaling", 0.04)), lvl)
	h["max_hp"] = new_max
	if heal_to_full:
		h["hp"] = new_max
		h["energy"] = float(rt.get("energy", 500.0))
	elif prev_max > 0.0 and h["alive"]:
		var ratio := float(h["hp"]) / prev_max
		h["hp"] = minf(new_max, ratio * new_max)
	h["max_energy"] = float(rt.get("energy", 500.0))


func step(steps_count: int = 1) -> void:
	for _i in range(steps_count):
		if game_over:
			return
		_step_once()


func _step_once() -> void:
	tick_count += 1
	match_time += dt

	var timers: Dictionary = rules.get("timers", {})
	var gates_delay := float(timers.get("openGatesDelay", 35.0))
	if not gates_open and match_time >= gates_delay:
		gates_open = true
		_emit("gates_opened", { "time": match_time })

	# 1. Passive XP trickle (23 XP/s + 20% per destroyed enemy Fort/Keep)
	if gates_open and match_time >= next_trickle_time:
		var period := float(timers.get("xpTricklePeriod", 1.0))
		next_trickle_time += period
		var base_trickle := float(rules.get("xp", {}).get("trickleBasePerSec", 23.0))
		var town_mod := float(rules.get("xp", {}).get("trickleTownHallBonus", 0.20))
		for team in range(2):
			var towns_down := team_forts_destroyed_by[team] + team_keeps_destroyed_by[team]
			var amt := base_trickle * (1.0 + town_mod * float(towns_down))
			grant_team_xp(team, amt, "trickle")

	# 2. Minion wave spawn every 30.0s
	if gates_open and match_time >= next_wave_time:
		next_wave_time += float(timers.get("minionWaveInterval", 30.0))
		_spawn_minion_waves()

	# 3. 60s global scaling ticks (up to 60 ticks)
	var max_scale := int(timers.get("maxScalingTicks", 60))
	if scaling_ticks < max_scale and match_time >= next_scaling_time:
		scaling_ticks += 1
		next_scaling_time += float(timers.get("scalingInterval", 60.0))
		_emit("scaling_tick", { "ticks": scaling_ticks })

	# 4. Mercenary camps & Shrine objective
	_update_merc_camps()
	_update_objective()

	# 5. Update heroes (timers, buffs, regen, bots, movement, AA)
	for h in heroes:
		_update_hero(h)

	# 6. Update minions, structures, projectiles, globes, pings
	_update_minions()
	_update_structures()
	_update_projectiles()
	_update_regen_globes()
	_update_pings()


func issue_ping(hero_uid: int, kind: String, pos: Vector2) -> bool:
	if hero_uid < 0 or hero_uid >= heroes.size():
		return false
	var h: Dictionary = heroes[hero_uid]
	var rec := {
		"id": _alloc_id(),
		"uid": hero_uid,
		"team": int(h["team"]),
		"kind": kind,
		"pos": pos,
		"rem": 4.0,
	}
	pings.append(rec)
	if pings.size() > 24:
		pings.pop_front()
	_emit("ping_issued", rec)
	return true


func _update_pings() -> void:
	var kept: Array[Dictionary] = []
	for pg in pings:
		pg["rem"] = float(pg["rem"]) - dt
		if float(pg["rem"]) > 0.0:
			kept.append(pg)
	pings = kept


func grant_team_xp(team: int, amount: float, source: String, contributor_uid: int = -1) -> void:
	if amount <= 0.0 or team < 0 or team > 1:
		return
	team_xp[team] += amount
	if contributor_uid >= 0 and contributor_uid < heroes.size():
		heroes[contributor_uid]["xp_contributed"] += amount
	var info := HosCombat.compute_level_info(team_xp[team], rules)
	var prev_lvl := team_level[team]
	team_level[team] = int(info["level"])
	team_combined_level[team] = float(info["combined"])
	if team_level[team] > prev_lvl:
		for h in heroes:
			if int(h["team"]) == team:
				_recalc_hero_stats(h, false)
		_emit("team_level_up", { "team": team, "level": team_level[team], "source": source })


func get_unlocked_talent_tiers(h: Dictionary) -> Array[int]:
	var tiers: Array[int] = []
	var tier_levels: Array = rules.get("talentTierLevels", [1, 4, 7, 10, 13, 16, 20])
	var lvl: int = team_level[int(h["team"])]
	var picked: Dictionary = h["picked_talents"]
	for i in range(tier_levels.size()):
		var tier_num := i + 1
		if lvl >= int(tier_levels[i]) and not picked.has(tier_num):
			tiers.append(tier_num)
	return tiers


func pick_talent(hero_uid: int, tier: int, talent_id: String) -> bool:
	if hero_uid < 0 or hero_uid >= heroes.size():
		return false
	var h: Dictionary = heroes[hero_uid]
	var unlocked := get_unlocked_talent_tiers(h)
	if not unlocked.has(tier):
		return false
	var talents: Array = h["runtime"].get("talents", [])
	for t in talents:
		if int(t.get("tier", 0)) == tier and str(t.get("id", "")) == talent_id:
			h["picked_talents"][tier] = talent_id
			if str(t.get("unlock", "")) == "R":
				h["heroic_unlocked"] = true
			HosCatalog.apply_talent_patch(h["runtime"], t)
			_recalc_hero_stats(h, false)
			_emit("talent_picked", { "uid": hero_uid, "tier": tier, "talent": talent_id })
			return true
	return false


func issue_move(hero_uid: int, world_xz: Vector2) -> void:
	if hero_uid < 0 or hero_uid >= heroes.size():
		return
	var h: Dictionary = heroes[hero_uid]
	if not h["alive"]:
		return
	var b: Dictionary = bg.get("bounds", {})
	h["move_target"] = Vector2(
		clampf(world_xz.x, float(b.get("minX", -72.0)), float(b.get("maxX", 72.0))),
		clampf(world_xz.y, float(b.get("minZ", -38.0)), float(b.get("maxZ", 38.0)))
	)
	h["attack_target_id"] = -1
	h["mount_casting"] = 0.0
	h["hearth_casting"] = 0.0


func issue_mount(hero_uid: int) -> bool:
	if hero_uid < 0 or hero_uid >= heroes.size():
		return false
	var h: Dictionary = heroes[hero_uid]
	if not h["alive"] or h["mounted"] or float(h["mount_cd"]) > 0.0:
		return false
	var cc := _get_cc_flags(h)
	if (cc & (HosCombat.CC_STUN | HosCombat.CC_ROOT | HosCombat.CC_SILENCE | HosCombat.CC_STASIS)) != 0:
		return false
	h["mount_casting"] = float(rules.get("combat", {}).get("mountCastTime", 1.0))
	h["hearth_casting"] = 0.0
	h["move_target"] = h["pos"]
	return true


func issue_hearthstone(hero_uid: int) -> bool:
	if hero_uid < 0 or hero_uid >= heroes.size():
		return false
	var h: Dictionary = heroes[hero_uid]
	if not h["alive"]:
		return false
	h["hearth_casting"] = float(rules.get("combat", {}).get("hearthstoneCastTime", 6.0))
	h["mount_casting"] = 0.0
	h["move_target"] = h["pos"]
	return true


func use_healing_fountain(hero_uid: int) -> bool:
	if hero_uid < 0 or hero_uid >= heroes.size():
		return false
	var h: Dictionary = heroes[hero_uid]
	if not h["alive"] or float(h["fountain_cd"]) > 0.0:
		return false
	var team := int(h["team"])
	for st in structures:
		if st["alive"] and st["is_fountain"] and int(st["team"]) == team:
			if Vector2(h["pos"]).distance_to(Vector2(st["pos"])) <= 4.5:
				var c: Dictionary = rules.get("combat", {})
				h["fountain_cd"] = float(c.get("fountainCooldown", 120.0))
				h["fountain_hot_timer"] = float(c.get("fountainDuration", 20.0))
				h["fountain_hot_accum"] = 0.0
				_emit("fountain_used", { "uid": hero_uid, "fountain": st["id"], "pos": st["pos"] })
				return true
	return false


func cast_ability(hero_uid: int, slot: String, aim_xz: Vector2) -> bool:
	if hero_uid < 0 or hero_uid >= heroes.size():
		return false
	var h: Dictionary = heroes[hero_uid]
	if not h["alive"]:
		return false
	if slot == "R" and not h["heroic_unlocked"]:
		return false
	var cc := _get_cc_flags(h)
	if (cc & (HosCombat.CC_STUN | HosCombat.CC_SILENCE | HosCombat.CC_STASIS)) != 0:
		return false
	var abs_dict: Dictionary = h["runtime"].get("abilities", {})
	if not abs_dict.has(slot):
		return false
	if float(h["ability_cds"].get(slot, 0.0)) > 0.0:
		return false
	var ab: Dictionary = abs_dict[slot]
	var cost := float(ab.get("energyCost", 0.0))
	if float(h["energy"]) < cost:
		return false

	h["energy"] = maxf(0.0, float(h["energy"]) - cost)
	h["ability_cds"][slot] = float(ab.get("cooldown", 5.0))
	h["mounted"] = false
	h["mount_casting"] = 0.0
	h["hearth_casting"] = 0.0

	var lvl: int = team_level[int(h["team"])]
	var ab_scale := float(ab.get("scaling", 0.04))
	var dmg := HosCatalog.scale_value(float(ab.get("damage", 0.0)), ab_scale, lvl)
	var heal := HosCatalog.scale_value(float(ab.get("heal", 0.0)), ab_scale, lvl)
	var shld := HosCatalog.scale_value(float(ab.get("shield", 0.0)), ab_scale, lvl)
	var pct_dmg := float(ab.get("percentMaxHpDamage", 0.0))
	var rng := float(ab.get("range", 5.0))
	var rad := float(ab.get("radius", 2.0))
	var ab_type := str(ab.get("type", "area_point"))
	var origin: Vector2 = h["pos"]
	var dir := (aim_xz - origin)
	var target_pt := origin + (dir.normalized() * minf(dir.length(), rng) if dir.length() > 0.01 else Vector2(1.0 if int(h["team"]) == 0 else -1.0, 0.0) * rng)

	match ab_type:
		"projectile":
			var vel_dir := (target_pt - origin).normalized()
			if vel_dir.length() < 0.01:
				vel_dir = Vector2(1.0 if int(h["team"]) == 0 else -1.0, 0.0)
			projectiles.append({
				"id": _alloc_id(),
				"owner_uid": hero_uid,
				"team": int(h["team"]),
				"pos": origin,
				"vel": vel_dir * float(ab.get("speed", 18.0)),
				"rem_dist": rng,
				"radius": rad,
				"damage": dmg,
				"damage_kind": str(ab.get("damageKind", "ability")),
				"pct_dmg": pct_dmg,
				"cc": ab.get("cc", {}),
			})
		"dash":
			if (cc & HosCombat.CC_ROOT) == 0:
				h["pos"] = target_pt
				h["move_target"] = target_pt
				h["teleport_rev"] = int(h["teleport_rev"]) + 1
			var self_shld := HosCatalog.scale_value(float(ab.get("selfShield", 0.0)), ab_scale, lvl)
			if self_shld > 0.0:
				h["shield"] = float(h["shield"]) + self_shld
			if dmg > 0.0 and rad > 0.0:
				_apply_aoe_damage(h, h["pos"], rad, dmg, str(ab.get("damageKind", "ability")), pct_dmg, ab)
		"area_point":
			_apply_aoe_damage(h, target_pt, rad, dmg, str(ab.get("damageKind", "ability")), pct_dmg, ab)
		"self_aoe":
			_apply_aoe_damage(h, origin, rad, dmg, str(ab.get("damageKind", "ability")), pct_dmg, ab)
		"self_buff":
			var sb: Dictionary = ab.get("selfBuff", {})
			_apply_def_buff(h, sb)
		"ally_heal":
			var ally = _find_lowest_ally_hero(int(h["team"]), target_pt, rng + 2.0)
			if ally != null:
				_heal_hero(h, ally, heal)
				if ab.has("allyBuff"):
					_apply_def_buff(ally, ab["allyBuff"])
		"ally_aoe_heal":
			for ally in heroes:
				if ally["alive"] and int(ally["team"]) == int(h["team"]) and Vector2(ally["pos"]).distance_to(origin) <= rad:
					_heal_hero(h, ally, heal)
					if ab.has("allyBuff"):
						_apply_def_buff(ally, ab["allyBuff"])
		"ally_shield":
			var ally_s = _find_lowest_ally_hero(int(h["team"]), target_pt, rng + 2.0)
			if ally_s != null:
				ally_s["shield"] = float(ally_s["shield"]) + shld
		"ally_aoe_shield":
			for ally_a in heroes:
				if ally_a["alive"] and int(ally_a["team"]) == int(h["team"]) and Vector2(ally_a["pos"]).distance_to(origin) <= rad:
					ally_a["shield"] = float(ally_a["shield"]) + shld
					if ab.has("allyBuff"):
						_apply_def_buff(ally_a, ab["allyBuff"])

	_emit("ability_cast", {
		"uid": hero_uid,
		"hero_id": str(h["hero_id"]),
		"ability_id": str(ab.get("id", "")),
		"slot": slot,
		"team": int(h["team"]),
		"heroic": bool(ab.get("heroic", false)),
		"is_player": bool(h["is_player"]),
		"origin": origin,
		"target": target_pt,
		"radius": rad,
		"type": ab_type,
	})
	return true


func _apply_def_buff(target: Dictionary, cfg: Dictionary) -> void:
	var dur := float(cfg.get("duration", 2.0))
	var dflag := HosCombat.def_flag_from_name(str(cfg.get("defense", "NONE")))
	if dflag != 0:
		target["buffs"].append({ "kind": "def", "flag": dflag, "amount": 0.0, "rem": dur })
		if dflag == HosCombat.DEF_UNSTOPPABLE:
			# Cleanse active CC buffs immediately
			var kept: Array = []
			for b in target["buffs"]:
				if str(b.get("kind", "")) != "cc":
					kept.append(b)
			target["buffs"] = kept
	var arm := float(cfg.get("armorBonus", 0.0))
	if absf(arm) > 0.01:
		target["buffs"].append({ "kind": "armor", "flag": 0, "amount": arm, "rem": dur })


func _apply_aoe_damage(caster: Dictionary, center: Vector2, rad: float, dmg: float, kind: String, pct_dmg: float, ab: Dictionary) -> void:
	var team := int(caster["team"])
	var total_dealt := 0.0
	var cc_cfg: Dictionary = ab.get("cc", {})
	var shred_cfg: Dictionary = ab.get("armorShred", {})

	for target in heroes:
		if target["alive"] and int(target["team"]) != team and Vector2(target["pos"]).distance_to(center) <= rad + float(target["runtime"].get("radius", 0.72)):
			var dealt := deal_damage_to_hero(caster, target, dmg, kind, pct_dmg)
			total_dealt += dealt
			if not cc_cfg.is_empty():
				_apply_cc(target, cc_cfg)
			if not shred_cfg.is_empty():
				target["buffs"].append({ "kind": "armor", "flag": 0, "amount": float(shred_cfg.get("amount", -25.0)), "rem": float(shred_cfg.get("duration", 3.0)) })

	for m in minions:
		if m["alive"] and int(m["team"]) != team and Vector2(m["pos"]).distance_to(center) <= rad + float(m["radius"]):
			total_dealt += _damage_minion(caster, m, dmg, pct_dmg)

	for st in structures:
		if st["alive"] and int(st["team"]) != team and Vector2(st["pos"]).distance_to(center) <= rad + float(st["radius"]):
			total_dealt += _damage_structure(caster, st, dmg)

	var leech := float(ab.get("selfHealFractionOfDamage", 0.0))
	if leech > 0.0 and total_dealt > 0.0:
		_heal_hero(caster, caster, total_dealt * leech)


func _apply_cc(target: Dictionary, cc_cfg: Dictionary) -> void:
	if (_get_def_flags(target) & (HosCombat.DEF_UNSTOPPABLE | HosCombat.DEF_INVULNERABLE)) != 0:
		return
	var flag := HosCombat.cc_flag_from_name(str(cc_cfg.get("flag", "")))
	if flag != 0:
		target["buffs"].append({
			"kind": "cc",
			"flag": flag,
			"amount": float(cc_cfg.get("amount", 0.0)),
			"rem": float(cc_cfg.get("duration", 1.0)),
		})


func _get_cc_flags(h: Dictionary) -> int:
	var flags := 0
	for b in h["buffs"]:
		if str(b.get("kind", "")) == "cc":
			flags |= int(b.get("flag", 0))
	return flags


func _get_def_flags(h: Dictionary) -> int:
	var flags := 0
	for b in h["buffs"]:
		if str(b.get("kind", "")) == "def":
			flags |= int(b.get("flag", 0))
	return flags


func _get_armor_totals(h: Dictionary) -> Vector2:
	var rt: Dictionary = h["runtime"]
	var phys := float(rt.get("baseArmorPhysical", 0.0))
	var spell := float(rt.get("baseArmorSpell", 0.0))
	var bonus := 0.0
	for b in h["buffs"]:
		if str(b.get("kind", "")) == "armor":
			bonus += float(b.get("amount", 0.0))
	return Vector2(
		HosCombat.clamp_armor(phys + bonus, rules),
		HosCombat.clamp_armor(spell + bonus, rules)
	)


func _get_slow_factor(h: Dictionary) -> float:
	var max_slow := 0.0
	for b in h["buffs"]:
		if str(b.get("kind", "")) == "cc" and int(b.get("flag", 0)) == HosCombat.CC_SLOW:
			max_slow = maxf(max_slow, float(b.get("amount", 0.0)))
	return clampf(1.0 - max_slow, 0.25, 1.0)


func deal_damage_to_hero(attacker: Dictionary, target: Dictionary, raw_damage: float, kind: String, pct_max_hp: float = 0.0) -> float:
	if not target["alive"]:
		return 0.0
	var arm := _get_armor_totals(target)
	var def_flags := _get_def_flags(target)
	var dmg := HosCombat.compute_damage(raw_damage, kind, arm.x, arm.y, def_flags, float(target["max_hp"]), pct_max_hp, rules)
	if dmg <= 0.0:
		return 0.0

	# Dismount & interrupt casts on damage
	target["mounted"] = false
	target["mount_casting"] = 0.0
	target["hearth_casting"] = 0.0

	var rem := dmg
	var sh := float(target["shield"])
	if sh > 0.0:
		var absorbed := minf(sh, rem)
		target["shield"] = sh - absorbed
		rem -= absorbed
	if rem > 0.0:
		target["hp"] = maxf(0.0, float(target["hp"]) - rem)

	if attacker != null and attacker.has("uid"):
		attacker["hero_damage"] = float(attacker["hero_damage"]) + dmg
		target["recent_attackers"][int(attacker["uid"])] = match_time

	# Record into 9.9s / max 30 Death Recap window (libGame_gv_deathRecap_MaxTimeElapsed_C = 9.9)
	var src_name := str(attacker.get("name", "Structure/Minion")) if (attacker is Dictionary and attacker.has("name")) else "Structure/Minion"
	var hist: Array = target["damage_history"]
	hist.append({ "t": match_time, "source": src_name, "kind": kind, "amount": dmg })
	while hist.size() > 30:
		hist.pop_front()

	_emit("hero_hit", { "uid": int(target["uid"]), "pos": target["pos"], "kind": kind, "damage": dmg })

	if float(target["hp"]) <= 0.0:
		_kill_hero(target, attacker)
	return dmg


func _kill_hero(victim: Dictionary, killer: Dictionary) -> void:
	victim["alive"] = false
	victim["deaths"] = int(victim["deaths"]) + 1
	victim["mounted"] = false
	victim["buffs"] = []
	# Snapshot last 9.9s damage history into last_death_recap
	var recap: Array = []
	for rec in victim["damage_history"]:
		if match_time - float(rec["t"]) <= 9.9:
			recap.append(rec)
	victim["last_death_recap"] = recap
	victim["damage_history"] = []
	var v_team := int(victim["team"])
	var k_team := 1 - v_team
	var v_lvl := team_level[v_team]
	victim["respawn_timer"] = HosCombat.get_death_timer(v_lvl, rules)
	team_kills[k_team] += 1

	var killer_uid := int(killer["uid"]) if (killer != null and killer.has("uid")) else -1
	if killer_uid >= 0:
		heroes[killer_uid]["kills"] = int(heroes[killer_uid]["kills"]) + 1

	var recent: Dictionary = victim["recent_attackers"]
	for a_uid in recent.keys():
		if int(a_uid) != killer_uid and match_time - float(recent[a_uid]) <= 5.0:
			heroes[int(a_uid)]["assists"] = int(heroes[int(a_uid)]["assists"]) + 1
	recent.clear()

	var kill_xp := HosCombat.compute_hero_kill_xp(v_lvl, team_combined_level[v_team], team_combined_level[k_team], rules)
	grant_team_xp(k_team, kill_xp, "hero_kill", killer_uid)
	_emit("hero_killed", {
		"victim": victim["uid"],
		"killer": killer_uid,
		"xp": kill_xp,
		"respawn": victim["respawn_timer"],
		"pos": victim["pos"],
		"team": v_team,
	})


func _heal_hero(healer: Dictionary, target: Dictionary, amount: float) -> void:
	if not target["alive"] or amount <= 0.0:
		return
	var before := float(target["hp"])
	target["hp"] = minf(float(target["max_hp"]), before + amount)
	var actual := float(target["hp"]) - before
	if healer != null and healer.has("uid") and actual > 0.0:
		healer["healing_done"] = float(healer["healing_done"]) + actual


func _spawn_minion_waves() -> void:
	wave_counter += 1
	var comp: Dictionary = rules.get("minions", {}).get("waveComposition", { "footman": 3, "wizard": 1, "ranged": 3 })
	var fort_period := int(rules.get("minions", {}).get("fortCatapultWavePeriod", 3))
	var cap := int(rules.get("minions", {}).get("catapultCapPerTeam", 15))
	var scale_mult := 1.0 + 0.03 * float(scaling_ticks)

	for lane_def in bg.get("lanes", []):
		var lane_id := str(lane_def.get("id", "top"))
		var wps_raw: Array = lane_def.get("waypoints", [])
		var wps: Array[Vector2] = []
		for w in wps_raw:
			wps.append(Vector2(float(w.get("x", 0.0)), float(w.get("z", 0.0))))

		for team in range(2):
			var enemy_team := 1 - team
			var path_pts := wps.duplicate()
			if team == 1:
				path_pts.reverse()
			var start_pos: Vector2 = path_pts[0]

			for kind in ["footman", "wizard", "ranged"]:
				var cnt := int(comp.get(kind, 0))
				for i in range(cnt):
					var jitter := Vector2(float(i - 1) * 0.9, float(i % 2) * 0.8 - 0.4)
					_spawn_minion(team, lane_id, kind, start_pos + jitter, path_pts, scale_mult)

			# Catapult rule: every wave if enemy keep down, or every 3rd wave if enemy fort down
			var keep_down := bool(lane_keep_down.get("%d_%s" % [enemy_team, lane_id], false))
			var fort_down := bool(lane_fort_down.get("%d_%s" % [enemy_team, lane_id], false))
			if keep_down or (fort_down and (wave_counter % fort_period == 0)):
				if _count_team_catapults(team) < cap:
					_spawn_minion(team, lane_id, "catapult", start_pos, path_pts, scale_mult)

	_emit("minion_wave_spawned", { "wave": wave_counter })


func _count_team_catapults(team: int) -> int:
	var n := 0
	for m in minions:
		if m["alive"] and int(m["team"]) == team and str(m["kind"]) == "catapult":
			n += 1
	return n


func _spawn_minion(team: int, lane_id: String, kind: String, pos: Vector2, path_pts: Array[Vector2], scale_mult: float) -> void:
	var st: Dictionary = rules.get("minions", {}).get("stats", {}).get(kind, {})
	var xp_map: Dictionary = rules.get("xp", {}).get("minionWaveXpBase", {})
	var hp := float(st.get("hp", 660.0)) * scale_mult
	minions.append({
		"id": _alloc_id(),
		"team": team,
		"lane": lane_id,
		"kind": kind,
		"pos": pos,
		"path": path_pts,
		"wp_idx": 1,
		"hp": hp,
		"max_hp": hp,
		"radius": float(st.get("radius", 0.68)),
		"speed": float(st.get("speed", 4.0)),
		"range": float(st.get("range", 1.5)),
		"damage": float(st.get("damage", 25.0)) * scale_mult,
		"period": float(st.get("period", 1.5)),
		"attack_cd": 0.0,
		"xp": float(xp_map.get(kind, 60.0)),
		"drops_globe": bool(st.get("dropsGlobe", false)),
		"alive": true,
	})


func _spawn_boss_pusher(team: int, lane_id: String) -> void:
	var lane_pts: Array[Vector2] = []
	for l in bg.get("lanes", []):
		if str(l.get("id", "")) == lane_id:
			for w in l.get("waypoints", []):
				lane_pts.append(Vector2(float(w.get("x", 0.0)), float(w.get("z", 0.0))))
			break
	if team == 1:
		lane_pts.reverse()
	var cfg: Dictionary = objective.get("boss_cfg", {})
	var scale_mult := 1.0 + 0.04 * float(scaling_ticks)
	var hp := float(cfg.get("hp", 19000.0)) * scale_mult
	minions.append({
		"id": _alloc_id(),
		"team": team,
		"lane": lane_id,
		"kind": "boss_pusher",
		"pos": Vector2(objective["pos"]),
		"path": lane_pts,
		"wp_idx": mini(3, lane_pts.size() - 1),
		"hp": hp,
		"max_hp": hp,
		"radius": float(cfg.get("radius", 1.8)),
		"speed": float(cfg.get("speed", 3.5)),
		"range": float(cfg.get("range", 2.2)),
		"damage": float(cfg.get("damage", 400.0)) * scale_mult,
		"period": float(cfg.get("period", 1.0)),
		"attack_cd": 0.0,
		"xp": 0.0,
		"drops_globe": false,
		"alive": true,
	})
	_emit("boss_pusher_spawned", { "team": team, "lane": lane_id, "hp": hp })


func _update_merc_camps() -> void:
	for mc in merc_camps:
		if str(mc["state"]) == "waiting" and match_time >= float(mc["spawn_at"]):
			mc["state"] = "ready"
			mc["defender_hp"] = float(mc["defender_max_hp"])
			_emit("merc_camp_ready", { "id": mc["id"] })


func damage_merc_camp(hero_uid: int, camp_id: String, dmg: float) -> bool:
	for mc in merc_camps:
		if str(mc["id"]) == camp_id and str(mc["state"]) == "ready":
			mc["defender_hp"] = maxf(0.0, float(mc["defender_hp"]) - dmg)
			if float(mc["defender_hp"]) <= 0.0:
				var team := int(heroes[hero_uid]["team"])
				mc["state"] = "waiting"
				mc["spawn_at"] = match_time + float(mc["respawn"])
				grant_team_xp(team, float(mc["defender_xp"]), "merc_camp", hero_uid)
				# Spawn laner mercs
				var lane_id := str(mc["lane"])
				var lane_pts: Array[Vector2] = []
				for l in bg.get("lanes", []):
					if str(l.get("id", "")) == lane_id:
						for w in l.get("waypoints", []):
							lane_pts.append(Vector2(float(w.get("x", 0.0)), float(w.get("z", 0.0))))
						break
				if team == 1:
					lane_pts.reverse()
				for i in range(int(mc["laner_count"])):
					minions.append({
						"id": _alloc_id(),
						"team": team,
						"lane": lane_id,
						"kind": "merc_" + str(mc["kind"]),
						"pos": Vector2(mc["pos"]) + Vector2(float(i) * 1.1, 0.0),
						"path": lane_pts,
						"wp_idx": 2 if team == 0 else mini(2, lane_pts.size() - 1),
						"hp": float(mc["laner_hp"]),
						"max_hp": float(mc["laner_hp"]),
						"radius": 1.0,
						"speed": 4.0,
						"range": float(mc["laner_range"]),
						"damage": float(mc["laner_damage"]),
						"period": 1.5,
						"attack_cd": 0.0,
						"xp": 0.0,
						"drops_globe": false,
						"alive": true,
					})
				_emit("merc_camp_captured", { "id": camp_id, "team": team })
				return true
	return false


func _update_objective() -> void:
	var st := str(objective["state"])
	if st == "idle" or st == "cooldown":
		if match_time >= float(objective["next_preview_at"]):
			objective["state"] = "preview"
			objective["active_at"] = match_time + float(objective["preview_delay"])
			_emit("objective_preview", { "active_at": objective["active_at"] })
	elif st == "preview":
		if match_time >= float(objective["active_at"]):
			objective["state"] = "active"
			objective["progress"] = [0.0, 0.0]
			_emit("objective_active", { "time": match_time })
	elif st == "active":
		var cap_r := float(objective["capture_radius"])
		var opos: Vector2 = objective["pos"]
		var in_zone := [0, 0]
		for h in heroes:
			if h["alive"] and Vector2(h["pos"]).distance_to(opos) <= cap_r:
				in_zone[int(h["team"])] += 1
		if in_zone[0] > 0 and in_zone[1] == 0:
			objective["progress"][0] = float(objective["progress"][0]) + dt
		elif in_zone[1] > 0 and in_zone[0] == 0:
			objective["progress"][1] = float(objective["progress"][1]) + dt
		var dur := float(objective["capture_duration"])
		for team in range(2):
			if float(objective["progress"][team]) >= dur:
				objective["state"] = "cooldown"
				objective["activations"] = int(objective["activations"]) + 1
				objective["next_preview_at"] = match_time + float(objective["cooldown"]) - float(objective["preview_delay"])
				var push_lane := "top" if (int(objective["activations"]) % 2 == 1) else "bot"
				_spawn_boss_pusher(team, push_lane)
				_emit("objective_captured", { "team": team, "lane": push_lane })
				break


func _update_hero(h: Dictionary) -> void:
	# Respawn timer
	if not h["alive"]:
		h["respawn_timer"] = maxf(0.0, float(h["respawn_timer"]) - dt)
		if float(h["respawn_timer"]) <= 0.0:
			h["alive"] = true
			h["pos"] = Vector2(h["spawn_pos"])
			h["move_target"] = Vector2(h["spawn_pos"])
			h["teleport_rev"] = int(h["teleport_rev"]) + 1
			_recalc_hero_stats(h, true)
			_emit("hero_respawned", { "uid": h["uid"] })
		return

	# Tick buffs & cooldowns
	var next_buffs: Array = []
	for b in h["buffs"]:
		b["rem"] = float(b["rem"]) - dt
		if float(b["rem"]) > 0.0:
			next_buffs.append(b)
	h["buffs"] = next_buffs

	h["attack_cd"] = maxf(0.0, float(h["attack_cd"]) - dt)
	h["mount_cd"] = maxf(0.0, float(h["mount_cd"]) - dt)
	h["fountain_cd"] = maxf(0.0, float(h["fountain_cd"]) - dt)
	for slot in ["Q", "W", "E", "R"]:
		h["ability_cds"][slot] = maxf(0.0, float(h["ability_cds"][slot]) - dt)

	# Passive HP / Mana regen + Spawn Hall heal
	var rt: Dictionary = h["runtime"]
	var lvl: int = team_level[int(h["team"])]
	var hp_regen := HosCatalog.scale_value(float(rt.get("hpRegen", 3.5)), float(rt.get("hpScaling", 0.04)), lvl)
	var mp_regen := float(rt.get("energyRegen", 3.0))
	if Vector2(h["pos"]).distance_to(Vector2(h["spawn_pos"])) <= 6.0:
		hp_regen += float(h["max_hp"]) * 0.12
		mp_regen += float(h["max_energy"]) * 0.12
	h["hp"] = minf(float(h["max_hp"]), float(h["hp"]) + hp_regen * dt)
	h["energy"] = minf(float(h["max_energy"]), float(h["energy"]) + mp_regen * dt)

	# Healing Fountain 20s HoT/MoT (1s ticks: 1.95% HP, 1.56% MP)
	var c: Dictionary = rules.get("combat", {})
	if float(h["fountain_hot_timer"]) > 0.0:
		h["fountain_hot_timer"] = maxf(0.0, float(h["fountain_hot_timer"]) - dt)
		h["fountain_hot_accum"] = float(h["fountain_hot_accum"]) + dt
		while float(h["fountain_hot_accum"]) >= 1.0 - 0.0001:
			h["fountain_hot_accum"] = float(h["fountain_hot_accum"]) - 1.0
			h["hp"] = minf(float(h["max_hp"]), float(h["hp"]) + float(h["max_hp"]) * float(c.get("fountainHpFractionPerSec", 0.0195)))
			h["energy"] = minf(float(h["max_energy"]), float(h["energy"]) + float(h["max_energy"]) * float(c.get("fountainMpFractionPerSec", 0.0156)))

	# Regen Globe 5s HoT/MoT
	if float(h["globe_hot_timer"]) > 0.0:
		h["globe_hot_timer"] = maxf(0.0, float(h["globe_hot_timer"]) - dt)
		h["globe_hot_accum"] = float(h["globe_hot_accum"]) + dt
		while float(h["globe_hot_accum"]) >= 1.0 - 0.0001:
			h["globe_hot_accum"] = float(h["globe_hot_accum"]) - 1.0
			var gh := float(c.get("regenGlobeHpFlatPerSec", 15.0)) + float(h["max_hp"]) * float(c.get("regenGlobeHpFractionPerSec", 0.018))
			var gm := float(c.get("regenGlobeMpFlatPerSec", 4.0)) + float(h["max_energy"]) * float(c.get("regenGlobeMpFractionPerSec", 0.014))
			h["hp"] = minf(float(h["max_hp"]), float(h["hp"]) + gh)
			h["energy"] = minf(float(h["max_energy"]), float(h["energy"]) + gm)

	# Mount cast completion
	if float(h["mount_casting"]) > 0.0:
		h["mount_casting"] = maxf(0.0, float(h["mount_casting"]) - dt)
		if float(h["mount_casting"]) <= 0.0:
			h["mounted"] = true
			h["mount_cd"] = float(c.get("mountCooldown", 4.0))

	# Hearthstone cast completion
	if float(h["hearth_casting"]) > 0.0:
		h["hearth_casting"] = maxf(0.0, float(h["hearth_casting"]) - dt)
		if float(h["hearth_casting"]) <= 0.0:
			h["pos"] = Vector2(h["spawn_pos"])
			h["move_target"] = Vector2(h["spawn_pos"])
			h["teleport_rev"] = int(h["teleport_rev"]) + 1
			h["hp"] = float(h["max_hp"])
			h["energy"] = float(h["max_energy"])
			_emit("hero_hearthstone", { "uid": h["uid"] })

	# Utility Bot AI for non-player heroes
	if not bool(h["is_player"]):
		_run_bot_ai(h)

	# Movement (respecting Stun / Root / Stasis / Slow / Mount +30% / Gates)
	var cc := _get_cc_flags(h)
	if (cc & (HosCombat.CC_STUN | HosCombat.CC_ROOT | HosCombat.CC_STASIS)) == 0 and float(h["mount_casting"]) <= 0.0 and float(h["hearth_casting"]) <= 0.0:
		var spd := float(rt.get("speed", float(c.get("heroBaseMovementSpeed", 4.8398))))
		if h["mounted"]:
			spd *= (1.0 + float(c.get("mountSpeedBonus", 0.30)))
		spd *= _get_slow_factor(h)
		var pos: Vector2 = h["pos"]
		var tgt: Vector2 = h["move_target"]
		# Keep heroes inside own base before 35s gates open
		if not gates_open:
			if int(h["team"]) == 0:
				tgt.x = minf(tgt.x, -46.0)
			else:
				tgt.x = maxf(tgt.x, 46.0)
		var delta := tgt - pos
		var dist := delta.length()
		if dist > 0.05:
			var step_d := minf(dist, spd * dt)
			h["pos"] = pos + delta.normalized() * step_d

	# Auto-attack if in range and not stunned/blinded/stasis/mounted
	if float(h["attack_cd"]) <= 0.0 and not h["mounted"] and (cc & (HosCombat.CC_STUN | HosCombat.CC_STASIS)) == 0:
		_try_hero_auto_attack(h, (cc & HosCombat.CC_BLIND) != 0)


func _try_hero_auto_attack(h: Dictionary, is_blind: bool) -> void:
	var rt: Dictionary = h["runtime"]
	var rng := float(rt.get("attackRange", 1.5)) + 0.8
	var pos: Vector2 = h["pos"]
	var team := int(h["team"])
	var lvl: int = team_level[team]
	var dmg := 0.0 if is_blind else HosCatalog.scale_value(float(rt.get("attackDamage", 90.0)), float(rt.get("attackScaling", 0.04)), lvl)

	# Priority: enemy hero -> enemy minion -> enemy structure
	var best_hero = null
	var best_d := rng
	for e in heroes:
		if e["alive"] and int(e["team"]) != team:
			var d := pos.distance_to(Vector2(e["pos"]))
			if d <= best_d:
				best_d = d
				best_hero = e
	if best_hero != null:
		h["attack_cd"] = float(rt.get("attackPeriod", 1.0))
		if dmg > 0.0:
			deal_damage_to_hero(h, best_hero, dmg, "basic")
		return

	var best_m = null
	best_d = rng + 0.5
	for m in minions:
		if m["alive"] and int(m["team"]) != team:
			var d := pos.distance_to(Vector2(m["pos"]))
			if d <= best_d:
				best_d = d
				best_m = m
	if best_m != null:
		h["attack_cd"] = float(rt.get("attackPeriod", 1.0))
		if dmg > 0.0:
			_damage_minion(h, best_m, dmg, 0.0)
		return

	for st in structures:
		if st["alive"] and int(st["team"]) != team and pos.distance_to(Vector2(st["pos"])) <= rng + float(st["radius"]):
			h["attack_cd"] = float(rt.get("attackPeriod", 1.0))
			if dmg > 0.0:
				_damage_structure(h, st, dmg)
			return


func _run_bot_ai(h: Dictionary) -> void:
	# Auto-pick unlocked talents (every 1s logic modeled on ailib.galaxy)
	var unlocked := get_unlocked_talent_tiers(h)
	if not unlocked.is_empty():
		var tier := unlocked[0]
		for t in h["runtime"].get("talents", []):
			if int(t.get("tier", 0)) == tier:
				pick_talent(int(h["uid"]), tier, str(t.get("id", "")))
				break

	if not gates_open:
		return

	var team := int(h["team"])
	var pos: Vector2 = h["pos"]
	var hp_ratio := float(h["hp"]) / maxf(float(h["max_hp"]), 1.0)

	# Goal 1: Retreat / Healing Fountain when low HP
	if hp_ratio < 0.30:
		if float(h["fountain_cd"]) <= 0.0:
			for st in structures:
				if st["alive"] and st["is_fountain"] and int(st["team"]) == team:
					if pos.distance_to(Vector2(st["pos"])) <= 4.0:
						use_healing_fountain(int(h["uid"]))
					else:
						h["move_target"] = Vector2(st["pos"])
					return
		h["move_target"] = Vector2(h["spawn_pos"])
		return

	# Goal 2: Contest active Shrine Objective
	if str(objective["state"]) == "active":
		var opos: Vector2 = objective["pos"]
		if pos.distance_to(opos) > 16.0 and not h["mounted"] and float(h["mount_cd"]) <= 0.0 and float(h["mount_casting"]) <= 0.0:
			issue_mount(int(h["uid"]))
			return
		h["move_target"] = opos + Vector2(float(int(h["slot"]) - 2) * 1.2, 0.0)
		_bot_try_cast_combat(h)
		return

	# Goal 3: Lane push / skirmish along assigned lane
	var enemy = _find_nearest_enemy_hero(team, pos, 11.0)
	if enemy != null:
		var epos: Vector2 = enemy["pos"]
		var desired_rng := maxf(1.2, float(h["runtime"].get("attackRange", 1.5)) - 0.3)
		if pos.distance_to(epos) > desired_rng:
			h["move_target"] = epos
		else:
			h["move_target"] = pos
		_bot_try_cast_combat(h)
		return

	# Advance along assigned lane toward enemy core
	var target_lane := str(h["assigned_lane"])
	var lane_goal := Vector2(56.0 if team == 0 else -56.0, -24.0 if target_lane == "top" else 24.0)
	# Stop at frontmost enemy structure or minion in lane
	var best_pt := lane_goal
	var best_dist := 9999.0
	for m in minions:
		if m["alive"] and int(m["team"]) != team and str(m["lane"]) == target_lane:
			var d := pos.distance_to(Vector2(m["pos"]))
			if d < best_dist:
				best_dist = d
				best_pt = Vector2(m["pos"])
	if best_dist > 9000.0:
		for st in structures:
			if st["alive"] and int(st["team"]) != team and (str(st["lane"]) == target_lane or str(st["kind"]) == "core"):
				var d := pos.distance_to(Vector2(st["pos"]))
				if d < best_dist:
					best_dist = d
					best_pt = Vector2(st["pos"])
	h["move_target"] = best_pt
	if best_dist < 8.0:
		_bot_try_cast_combat(h)


func _bot_try_cast_combat(h: Dictionary) -> void:
	var team := int(h["team"])
	var pos: Vector2 = h["pos"]
	var enemy = _find_nearest_enemy_hero(team, pos, 9.0)
	var aim := Vector2(enemy["pos"]) if enemy != null else Vector2(h["move_target"])
	if str(h["role"]) == "Healer" or str(h["role"]) == "Support":
		var low_ally = _find_lowest_ally_hero(team, pos, 8.0)
		if low_ally != null and float(low_ally["hp"]) / maxf(float(low_ally["max_hp"]), 1.0) < 0.78:
			if cast_ability(int(h["uid"]), "Q", Vector2(low_ally["pos"])):
				return
			if h["heroic_unlocked"] and cast_ability(int(h["uid"]), "R", pos):
				return
	for slot in ["R", "Q", "W", "E"]:
		if slot == "R" and enemy == null:
			continue
		if cast_ability(int(h["uid"]), slot, aim):
			return


func _find_nearest_enemy_hero(team: int, pos: Vector2, max_dist: float):
	var best = null
	var bd := max_dist
	for e in heroes:
		if e["alive"] and int(e["team"]) != team:
			var d := pos.distance_to(Vector2(e["pos"]))
			if d < bd:
				bd = d
				best = e
	return best


func _find_lowest_ally_hero(team: int, pos: Vector2, max_dist: float):
	var best = null
	var lowest := 2.0
	for a in heroes:
		if a["alive"] and int(a["team"]) == team and pos.distance_to(Vector2(a["pos"])) <= max_dist:
			var r := float(a["hp"]) / maxf(float(a["max_hp"]), 1.0)
			if r < lowest:
				lowest = r
				best = a
	return best


func _update_minions() -> void:
	var alive_list: Array[Dictionary] = []
	for m in minions:
		if not m["alive"]:
			continue
		m["attack_cd"] = maxf(0.0, float(m["attack_cd"]) - dt)
		var pos: Vector2 = m["pos"]
		var team := int(m["team"])
		var rng := float(m["range"]) + 0.5

		# Find enemy minion or structure in range (or hero)
		var attacked := false
		var target_m = null
		var bd := rng + 0.8
		for em in minions:
			if em["alive"] and int(em["team"]) != team:
				var d := pos.distance_to(Vector2(em["pos"]))
				if d <= bd:
					bd = d
					target_m = em
		if target_m != null:
			attacked = true
			if float(m["attack_cd"]) <= 0.0:
				m["attack_cd"] = float(m["period"])
				_damage_minion(null, target_m, float(m["damage"]), 0.0)
		else:
			for st in structures:
				if st["alive"] and int(st["team"]) != team and pos.distance_to(Vector2(st["pos"])) <= rng + float(st["radius"]):
					attacked = true
					if float(m["attack_cd"]) <= 0.0:
						m["attack_cd"] = float(m["period"])
						_damage_structure(null, st, float(m["damage"]))
					break

		if not attacked:
			var path_pts: Array = m["path"]
			var wi := int(m["wp_idx"])
			if wi < path_pts.size():
				var wp: Vector2 = path_pts[wi]
				var delta := wp - pos
				if delta.length() <= 1.2 and wi + 1 < path_pts.size():
					m["wp_idx"] = wi + 1
					wp = path_pts[wi + 1]
					delta = wp - pos
				if delta.length() > 0.1:
					m["pos"] = pos + delta.normalized() * minf(delta.length(), float(m["speed"]) * dt)
		alive_list.append(m)
	minions = alive_list


func _damage_minion(attacker, m: Dictionary, raw_dmg: float, pct_max_hp: float) -> float:
	if not m["alive"]:
		return 0.0
	var cap := float(rules.get("combat", {}).get("maxVitalForFractionalDamage", 3651.0))
	var dmg := maxf(0.0, raw_dmg) + (minf(float(m["max_hp"]), cap) * pct_max_hp if pct_max_hp > 0.0 else 0.0)
	m["hp"] = maxf(0.0, float(m["hp"]) - dmg)
	if attacker != null and attacker.has("uid"):
		attacker["siege_damage"] = float(attacker["siege_damage"]) + dmg
	if float(m["hp"]) <= 0.0:
		m["alive"] = false
		var killer_team := 1 - int(m["team"])
		var xp := float(m["xp"])
		if xp > 0.0:
			# Award XP if last-hit by hero OR ally hero within soak range (12.0)
			var soaked: bool = (attacker != null and attacker is Dictionary and attacker.has("uid"))
			var contrib_uid: int = int(attacker["uid"]) if soaked else -1
			if not soaked:
				for h in heroes:
					if h["alive"] and int(h["team"]) == killer_team and Vector2(h["pos"]).distance_to(Vector2(m["pos"])) <= 12.0:
						soaked = true
						contrib_uid = int(h["uid"])
						break
			if soaked:
				grant_team_xp(killer_team, xp, "minion", contrib_uid)
		if bool(m["drops_globe"]):
			regen_globes.append({
				"id": _alloc_id(),
				"team": killer_team,
				"pos": Vector2(m["pos"]),
				"rem": 6.0,
			})
	return dmg


func _update_structures() -> void:
	for st in structures:
		if not st["alive"]:
			continue
		# Core shield regen after 8s out of combat
		if float(st["max_shield"]) > 0.0 and float(st["shield"]) < float(st["max_shield"]):
			if match_time - float(st["last_damaged_at"]) >= float(st["shield_delay"]):
				st["shield"] = minf(float(st["max_shield"]), float(st["shield"]) + float(st["shield_regen"]) * dt)

		if float(st["damage"]) <= 0.0:
			continue
		st["attack_cd"] = maxf(0.0, float(st["attack_cd"]) - dt)
		if float(st["attack_cd"]) > 0.0:
			continue
		var pos: Vector2 = st["pos"]
		var team := int(st["team"])
		var rng := float(st["range"])

		# Target nearest enemy minion first, then enemy hero
		var fired := false
		for m in minions:
			if m["alive"] and int(m["team"]) != team and pos.distance_to(Vector2(m["pos"])) <= rng:
				st["attack_cd"] = float(st["period"])
				_damage_minion(null, m, float(st["damage"]), 0.0)
				fired = true
				break
		if not fired:
			for h in heroes:
				if h["alive"] and int(h["team"]) != team and pos.distance_to(Vector2(h["pos"])) <= rng:
					st["attack_cd"] = float(st["period"])
					deal_damage_to_hero({}, h, float(st["damage"]), "basic")
					break


func _damage_structure(attacker, st: Dictionary, raw_dmg: float) -> float:
	if not st["alive"] or raw_dmg <= 0.0:
		return 0.0
	st["last_damaged_at"] = match_time
	var rem := raw_dmg
	var sh := float(st["shield"])
	if sh > 0.0:
		var abs_sh := minf(sh, rem)
		st["shield"] = sh - abs_sh
		rem -= abs_sh
	if rem > 0.0:
		st["hp"] = maxf(0.0, float(st["hp"]) - rem)
	if attacker != null and attacker.has("uid"):
		attacker["siege_damage"] = float(attacker["siege_damage"]) + raw_dmg
	if float(st["hp"]) <= 0.0:
		st["alive"] = false
		var k_team := 1 - int(st["team"])
		var kind := str(st["kind"])
		var lane := str(st["lane"])
		if float(st["xp"]) > 0.0:
			grant_team_xp(k_team, float(st["xp"]), "structure", int(attacker["uid"]) if (attacker != null and attacker.has("uid")) else -1)
		if kind == "fort":
			team_forts_destroyed_by[k_team] += 1
			lane_fort_down["%d_%s" % [int(st["team"]), lane]] = true
		elif kind == "keep":
			team_keeps_destroyed_by[k_team] += 1
			lane_keep_down["%d_%s" % [int(st["team"]), lane]] = true
		elif kind == "core":
			game_over = true
			winner_team = k_team
			_emit("match_ended", { "winner": winner_team, "time": match_time })
		_emit("structure_destroyed", { "id": st["id"], "kind": kind, "team": st["team"], "killer_team": k_team })
	return raw_dmg


func _update_projectiles() -> void:
	var kept: Array[Dictionary] = []
	for p in projectiles:
		var step_v: Vector2 = Vector2(p["vel"]) * dt
		p["pos"] = Vector2(p["pos"]) + step_v
		p["rem_dist"] = float(p["rem_dist"]) - step_v.length()
		var hit := false
		var caster: Dictionary = heroes[int(p["owner_uid"])]
		var team := int(p["team"])
		for h in heroes:
			if h["alive"] and int(h["team"]) != team and Vector2(p["pos"]).distance_to(Vector2(h["pos"])) <= float(p["radius"]):
				deal_damage_to_hero(caster, h, float(p["damage"]), str(p["damage_kind"]), float(p["pct_dmg"]))
				if not Dictionary(p["cc"]).is_empty():
					_apply_cc(h, p["cc"])
				hit = true
				break
		if not hit:
			for m in minions:
				if m["alive"] and int(m["team"]) != team and Vector2(p["pos"]).distance_to(Vector2(m["pos"])) <= float(p["radius"]):
					_damage_minion(caster, m, float(p["damage"]), float(p["pct_dmg"]))
					hit = true
					break
		if not hit and float(p["rem_dist"]) > 0.0:
			kept.append(p)
	projectiles = kept


func _update_regen_globes() -> void:
	var kept: Array[Dictionary] = []
	var dur := float(rules.get("combat", {}).get("regenGlobeDuration", 5.0))
	for g in regen_globes:
		g["rem"] = float(g["rem"]) - dt
		if float(g["rem"]) <= 0.0:
			continue
		var picked := false
		var gteam := int(g["team"])
		for h in heroes:
			if h["alive"] and (int(h["team"]) == gteam or float(g["rem"]) <= 3.0) and Vector2(h["pos"]).distance_to(Vector2(g["pos"])) <= 2.2:
				# Apply to all nearby allies within 6.0
				var pteam := int(h["team"])
				for ally in heroes:
					if ally["alive"] and int(ally["team"]) == pteam and Vector2(ally["pos"]).distance_to(Vector2(g["pos"])) <= 6.0:
						ally["globe_hot_timer"] = dur
						ally["globe_hot_accum"] = 0.0
				picked = true
				_emit("regen_globe_picked", { "team": pteam, "uid": h["uid"] })
				break
		if not picked:
			kept.append(g)
	regen_globes = kept


func _alloc_id() -> int:
	_next_entity_id += 1
	return _next_entity_id
