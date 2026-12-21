extends RefCounted

# Deterministic 60Hz authoritative 2.5D Smash simulation ported from
# OVERDARE Over Smash (4888 v14: ActionGameServer.lua, SideScrollAction_6.lua,
# WeaponMoves.lua, BrawlElements.lua).
# Strictly decoupled from MotionStudio NM / Kawaii / ezCloth visual layers.

const GRAVITY := 28.0
const BASE_MOVE_SPEED := 7.2
const JUMP_SPEED := 12.6
const DOUBLE_JUMP_SPEED := 11.4
const FIXED_DT := 1.0 / 60.0

var rules: Dictionary = {}
var weapons_data: Dictionary = {}
var weapon_order: Array[String] = []
var weapon_by_key: Dictionary = {}
var stage_data: Dictionary = {}

var mode := "brawl" # "duel" | "brawl" | "nm_lab"
var match_state := "fight" # "intro" | "fight" | "result"
var round_time := 180.0
var intro_timer := 0.0
var result_timer := 0.0
var hitstop_timer := 0.0
var winner_id := -1
var sim_tick := 0
var rng := RandomNumberGenerator.new()

var fighters: Array[Dictionary] = []
var projectiles: Array[Dictionary] = []
var vortices: Array[Dictionary] = [] # Staff black hole suck -> blow
var pickups: Array[Dictionary] = []
var events: Array[Dictionary] = [] # Drained by visual/audio/MotionStudio layer

func load_data(data_dir := "res://data") -> bool:
	var r: Variant = _read_json(data_dir.path_join("combat_rules.json"))
	var w: Variant = _read_json(data_dir.path_join("weapons.json"))
	var s: Variant = _read_json(data_dir.path_join("stage.json"))
	if not (r is Dictionary and w is Dictionary and s is Dictionary):
		return false
	rules = r
	weapons_data = w
	stage_data = s
	weapon_order.clear()
	weapon_by_key.clear()
	for entry in weapons_data.get("weapons", []):
		if entry is Dictionary and entry.has("key"):
			var k := str(entry["key"])
			weapon_order.append(k)
			weapon_by_key[k] = entry
	return not weapon_order.is_empty()

static func _read_json(path: String) -> Variant:
	var f := FileAccess.open(path, FileAccess.READ)
	if not f:
		return null
	var j := JSON.new()
	if j.parse(f.get_as_text()) != OK:
		return null
	return j.data

func start_match(new_mode := "brawl", seed_val := 488814, skip_intro := false) -> void:
	mode = new_mode
	rng.seed = seed_val
	sim_tick = 0
	hitstop_timer = 0.0
	winner_id = -1
	round_time = float(rules.get("round_seconds", 180.0))
	intro_timer = 0.0 if skip_intro else float(rules.get("intro_seconds", 3.6))
	match_state = "fight" if skip_intro else "intro"
	result_timer = 0.0
	fighters.clear()
	projectiles.clear()
	vortices.clear()
	pickups.clear()
	events.clear()

	var palette := [
		Color("38bdf8"), # P1 Cyan
		Color("fb923c"), # P2 Amber
		Color("a78bfa"), # P3 Violet
		Color("34d399"), # P4 Emerald
	]
	var default_weapons := ["Katana", "Claymore", "Bow", "Hammer"]
	var names := ["NOVA", "BLAZE", "VEX", "TITAN"]
	var count := 4 if mode == "brawl" else 2
	var spawns: Array = stage_data.get("duel_spawns" if count == 2 else "spawns", [])

	for i in count:
		var sp: Dictionary = spawns[i % max(1, spawns.size())] if not spawns.is_empty() else {"x": -2.0 + i * 2.0, "y": 0.0, "facing": 1 if i % 2 == 0 else -1}
		var wk: String = default_weapons[i % default_weapons.size()]
		if not weapon_by_key.has(wk) and not weapon_order.is_empty():
			wk = weapon_order[0]
		var f := _make_fighter(i, names[i], i == 0, palette[i], Vector2(float(sp.get("x", 0.0)), float(sp.get("y", 0.0))), int(sp.get("facing", 1)), wk)
		if mode == "nm_lab" and i == 1:
			f["is_lab_dummy"] = true
			f["weapon"] = "SwordShield"
		fighters.append(f)

	_spawn_pickups()
	events.append({"type": "match_start", "mode": mode, "count": count})

func _make_fighter(id: int, label: String, is_player: bool, color: Color, pos: Vector2, facing: int, weapon_key: String) -> Dictionary:
	var gcfg: Dictionary = rules.get("guard", {})
	return {
		"id": id,
		"name": label,
		"is_player": is_player,
		"is_lab_dummy": false,
		"color": color,
		"pos": pos,
		"vel": Vector2.ZERO,
		"facing": 1 if facing >= 0 else -1,
		"grounded": true,
		"jumps_left": 2,
		"drop_through_timer": 0.0,
		"hp": float(rules.get("max_hp", 100.0)),
		"max_hp": float(rules.get("max_hp", 100.0)),
		"alive": true,
		"respawn_timer": 0.0,
		"invuln_timer": float(rules.get("spawn_guard_seconds", 1.5)),
		"kos": 0,
		"deaths": 0,
		"combo_count": 0,
		"combo_reset_timer": 0.0,
		"last_hit_by": -1,
		"last_hit_timer": 0.0,
		# Weapon
		"weapon": weapon_key,
		"weapon_cd": 0.0,
		# Guard & Parry (4888 v14 exact rules)
		"guarding": false,
		"guard_meter": float(gcfg.get("max_meter", 40.0)),
		"guard_max": float(gcfg.get("max_meter", 40.0)),
		"guard_press_time": -10.0,
		"guard_break_timer": 0.0,
		# Ultimate & Super Armor
		"ult": 0.0,
		"ult_armor_timer": 0.0,
		"ult_hit_confirmed": false,
		"heavy_armor_timer": 0.0,
		# Action state
		"action": "", # "", "Combo", "Heavy", "Dodge", "DodgeAttack", "Dash", "Float", "AirAttack", "Plunge", "Ultimate", "Hit", "GuardBreak", "ParryStagger", "Frozen"
		"action_time": 0.0,
		"action_dur": 0.0,
		"action_step": 0,
		"action_hits_fired": [],
		"action_combo_queued": false,
		"action_cancel_at": 0.55,
		"action_is_heavy": false,
		"action_damage": 8.0,
		"action_knock_cm": 60.0,
		"action_lift": 0.0,
		"action_fwd_cm": 0.0,
		# Slide curve (t*(2-t)) exact ActionGameServer knockback
		"slide_active": false,
		"slide_dir": 1.0,
		"slide_dist": 0.0,
		"slide_dur": 0.24,
		"slide_elapsed": 0.0,
		"slide_applied": 0.0,
		# Elemental status
		"element": "", # "", "frost", "burn", "shock"
		"element_timer": 0.0,
		"frost_timer": 0.0,
		"frost_immune_timer": 0.0,
		"burn_timer": 0.0,
		"burn_tick_timer": 0.0,
		"shock_timer": 0.0,
		# Bot AI
		"ai_think_timer": 0.0,
		"ai_ult_cd": 9.0 + float(id) * 2.5,
		"ai_move": 0.0,
		"ai_guard": false,
		# Telemetry for rig/HUD
		"parry_flash_timer": 0.0,
		"echo_timer": 0.0,
		"last_slide_m": 0.0,
		"last_guard_chip": 0.0,
	}

func _spawn_pickups() -> void:
	pickups.clear()
	for ped in stage_data.get("pickup_pedestals", []):
		pickups.append({
			"pos": Vector2(float(ped.get("x", 0.0)), float(ped.get("y", 0.0)) + 0.55),
			"element": str(ped.get("element", "frost")),
			"active": true,
			"respawn_timer": 0.0,
		})

func swap_weapon(fighter_id: int, weapon_key: String, ignore_cooldown := false) -> bool:
	if fighter_id < 0 or fighter_id >= fighters.size():
		return false
	if not weapon_by_key.has(weapon_key):
		return false
	var f: Dictionary = fighters[fighter_id]
	if not ignore_cooldown and float(f.weapon_cd) > 0.0:
		return false
	f.weapon = weapon_key
	if not ignore_cooldown:
		f.weapon_cd = float(rules.get("weapon_swap_cooldown_s", 6.0))
	events.append({"type": "weapon_swap", "fighter": fighter_id, "weapon": weapon_key})
	return true

func cycle_weapon(fighter_id: int, ignore_cooldown := true) -> String:
	if fighter_id < 0 or fighter_id >= fighters.size() or weapon_order.is_empty():
		return ""
	var f: Dictionary = fighters[fighter_id]
	var idx := weapon_order.find(str(f.weapon))
	var next_k := weapon_order[(idx + 1) % weapon_order.size()]
	swap_weapon(fighter_id, next_k, ignore_cooldown)
	return next_k

func step(dt: float, player_input: Dictionary = {}) -> void:
	sim_tick += 1
	if hitstop_timer > 0.0:
		hitstop_timer = maxf(0.0, hitstop_timer - dt)
		return

	if match_state == "intro":
		intro_timer = maxf(0.0, intro_timer - dt)
		if intro_timer <= 0.0:
			match_state = "fight"
			events.append({"type": "banner", "text": "SMASH!"})
		return

	if match_state == "result":
		result_timer = maxf(0.0, result_timer - dt)
		if result_timer <= 0.0:
			start_match(mode, rng.randi())
		return

	if mode != "nm_lab":
		round_time = maxf(0.0, round_time - dt)
		if round_time <= 0.0:
			_finish_round()
			return

	for i in fighters.size():
		var f: Dictionary = fighters[i]
		var inp: Dictionary
		if f.is_player:
			inp = player_input
		elif f.is_lab_dummy:
			inp = {"move": 0.0, "jump": false, "drop": false, "attack": false, "heavy": false, "dodge": false, "float": false, "guard": bool(f.guarding), "ult": false}
		else:
			inp = _bot_input(f, dt)
		_tick_fighter(f, inp, dt)

	_tick_projectiles(dt)
	_tick_vortices(dt)
	_tick_pickups(dt)

func _tick_fighter(f: Dictionary, inp: Dictionary, dt: float) -> void:
	# Timers
	f.weapon_cd = maxf(0.0, float(f.weapon_cd) - dt)
	f.invuln_timer = maxf(0.0, float(f.invuln_timer) - dt)
	f.ult_armor_timer = maxf(0.0, float(f.ult_armor_timer) - dt)
	f.heavy_armor_timer = maxf(0.0, float(f.heavy_armor_timer) - dt)
	f.guard_break_timer = maxf(0.0, float(f.guard_break_timer) - dt)
	f.drop_through_timer = maxf(0.0, float(f.drop_through_timer) - dt)
	f.parry_flash_timer = maxf(0.0, float(f.parry_flash_timer) - dt)
	f.echo_timer = maxf(0.0, float(f.echo_timer) - dt)
	f.frost_immune_timer = maxf(0.0, float(f.frost_immune_timer) - dt)
	f.shock_timer = maxf(0.0, float(f.shock_timer) - dt)

	if float(f.combo_reset_timer) > 0.0:
		f.combo_reset_timer = maxf(0.0, float(f.combo_reset_timer) - dt)
		if float(f.combo_reset_timer) <= 0.0:
			f.combo_count = 0

	if float(f.last_hit_timer) > 0.0:
		f.last_hit_timer = maxf(0.0, float(f.last_hit_timer) - dt)
		if float(f.last_hit_timer) <= 0.0:
			f.last_hit_by = -1

	if float(f.element_timer) > 0.0:
		f.element_timer = maxf(0.0, float(f.element_timer) - dt)
		if float(f.element_timer) <= 0.0:
			f.element = ""

	# Check ult whiff refund when ult armor expires
	if float(f.ult_armor_timer) == 0.0 and bool(f.get("_ult_pending_refund", false)):
		f["_ult_pending_refund"] = false
		if not bool(f.ult_hit_confirmed):
			var refund := float(rules.get("ultimate", {}).get("whiff_refund", 30.0))
			f.ult = minf(100.0, float(f.ult) + refund)
			events.append({"type": "ult_refund", "fighter": int(f.id), "amount": refund})

	# Dead / respawn handling
	if not bool(f.alive):
		f.respawn_timer = maxf(0.0, float(f.respawn_timer) - dt)
		if float(f.respawn_timer) <= 0.0:
			_respawn_fighter(f)
		return

	# Burn DoT
	if float(f.burn_timer) > 0.0:
		f.burn_timer = maxf(0.0, float(f.burn_timer) - dt)
		f.burn_tick_timer = float(f.burn_tick_timer) - dt
		if float(f.burn_tick_timer) <= 0.0:
			var bcfg: Dictionary = rules.get("elements", {}).get("burn", {})
			f.burn_tick_timer = float(bcfg.get("tick_s", 0.5))
			var bdmg := float(bcfg.get("tick_damage", 3.0))
			f.hp = maxf(1.0, float(f.hp) - bdmg)
			events.append({"type": "burn_tick", "fighter": int(f.id), "pos": f.pos, "damage": bdmg})

	# Frost freeze/slow
	var speed_mult := 1.0
	if float(f.frost_timer) > 0.0:
		f.frost_timer = maxf(0.0, float(f.frost_timer) - dt)
		speed_mult = float(rules.get("elements", {}).get("frost", {}).get("slow_mult", 0.42))

	# Guard state & regen (4888 v14 exact)
	var gcfg: Dictionary = rules.get("guard", {})
	var want_guard := bool(inp.get("guard", false))
	var can_guard := float(f.guard_break_timer) <= 0.0 and float(f.shock_timer) <= 0.0 and str(f.action) in ["", "GuardHold"]
	if want_guard and can_guard and bool(f.grounded):
		if not bool(f.guarding):
			f.guard_press_time = float(sim_tick) * FIXED_DT
		f.guarding = true
	else:
		f.guarding = false
		if float(f.guard_break_timer) <= 0.0:
			f.guard_meter = minf(float(f.guard_max), float(f.guard_meter) + float(gcfg.get("regen_per_sec", 12.0)) * dt)

	# Authoritative t*(2-t) slide curve (normal hit 0.36m/0.24s, guard break 0.925m/0.52s)
	if bool(f.slide_active):
		f.slide_elapsed = minf(float(f.slide_elapsed) + dt, float(f.slide_dur))
		var u := clampf(float(f.slide_elapsed) / maxf(0.001, float(f.slide_dur)), 0.0, 1.0)
		var target_offset := float(f.slide_dist) * u * (2.0 - u)
		var delta_x := (target_offset - float(f.slide_applied)) * float(f.slide_dir)
		f.slide_applied = target_offset
		f.pos = Vector2(float(f.pos.x) + delta_x, float(f.pos.y))
		if u >= 1.0:
			f.slide_active = false

	# Action progression
	if str(f.action) != "":
		_tick_action(f, inp, dt)
	else:
		_tick_free_inputs(f, inp, dt, speed_mult)

	# Integrate gravity & stage collisions
	var pos: Vector2 = f.pos
	var vel: Vector2 = f.vel
	var prev_y := pos.y
	if not bool(f.grounded):
		vel.y -= GRAVITY * dt
	pos += vel * dt

	var landed_y := _resolve_stage_collision(prev_y, pos, vel, float(f.drop_through_timer) > 0.0)
	if is_finite(landed_y):
		if not bool(f.grounded) and vel.y < -6.0:
			events.append({"type": "land", "fighter": int(f.id), "pos": Vector2(pos.x, landed_y)})
		pos.y = landed_y
		vel.y = 0.0
		f.grounded = true
		f.jumps_left = 2
	else:
		f.grounded = false

	f.pos = pos
	f.vel = vel

	# Blast zone KO check
	var bz: Dictionary = stage_data.get("blast_zones", {})
	if pos.y < float(bz.get("fall_y", -7.8)) or pos.x < float(bz.get("left_x", -22.5)) or pos.x > float(bz.get("right_x", 22.5)) or pos.y > float(bz.get("top_y", 15.0)):
		_ko_fighter(f, "blast")

func _tick_free_inputs(f: Dictionary, inp: Dictionary, dt: float, speed_mult: float) -> void:
	if float(f.shock_timer) > 0.0:
		f.vel.x = move_toward(float(f.vel.x), 0.0, 28.0 * dt)
		return

	var move_x := clampf(float(inp.get("move", 0.0)), -1.0, 1.0)
	var walk_scale := float(rules.get("walk_scale", 1.3))
	var air_scale := float(rules.get("air_speed_scale", 1.3))
	var target_vx := 0.0
	if not bool(f.guarding):
		target_vx = move_x * BASE_MOVE_SPEED * (walk_scale if bool(f.grounded) else walk_scale * air_scale * 0.92) * speed_mult
		if absf(move_x) > 0.1:
			f.facing = 1 if move_x > 0.0 else -1
	var accel := 46.0 if bool(f.grounded) else 24.0
	f.vel.x = move_toward(float(f.vel.x), target_vx, accel * dt)

	if bool(inp.get("drop", false)) and bool(f.grounded) and float(f.pos.y) > 0.2:
		f.drop_through_timer = 0.22
		f.grounded = false
		f.vel.y = -2.2

	if bool(inp.get("jump", false)) and int(f.jumps_left) > 0 and not bool(f.guarding):
		var jv := JUMP_SPEED if int(f.jumps_left) == 2 else DOUBLE_JUMP_SPEED
		f.vel.y = jv
		f.grounded = false
		f.jumps_left = int(f.jumps_left) - 1
		events.append({"type": "jump", "fighter": int(f.id), "pos": f.pos})

	if bool(inp.get("ult", false)) and float(f.ult) >= 100.0:
		_start_ultimate(f)
		return
	if bool(inp.get("dodge", false)):
		_start_action(f, "Dodge")
		return
	if bool(inp.get("heavy", false)):
		if not bool(f.grounded) and bool(inp.get("drop", false)):
			_start_action(f, "Plunge")
		else:
			_start_action(f, "Heavy")
		return
	if bool(inp.get("float", false)) and bool(f.grounded):
		_start_action(f, "Float")
		return
	if bool(inp.get("attack", false)):
		if absf(move_x) > 0.65 and bool(f.grounded) and absf(float(f.vel.x)) > 6.5:
			_start_action(f, "Dash")
		elif not bool(f.grounded):
			_start_action(f, "AirAttack")
		else:
			_start_action(f, "Combo")

func _tick_action(f: Dictionary, inp: Dictionary, dt: float) -> void:
	f.action_time = float(f.action_time) + dt
	var act := str(f.action)
	var t := float(f.action_time)
	var dur := float(f.action_dur)

	# Allow dodge -> DodgeAttack cancel
	if act == "Dodge":
		var dodge_spd := BASE_MOVE_SPEED * float(rules.get("walk_scale", 1.3)) * float(rules.get("dodge_speed_scale", 1.45)) * 1.15
		f.vel.x = float(f.facing) * dodge_spd * (1.0 - 0.35 * clampf(t / maxf(0.01, dur), 0.0, 1.0))
		f.invuln_timer = maxf(float(f.invuln_timer), 0.04)
		if t >= 0.14 and bool(inp.get("attack", false)):
			_start_action(f, "DodgeAttack")
			return
	elif act == "Plunge":
		f.vel.y = -18.0
		f.vel.x *= 0.90
		if bool(f.grounded):
			_fire_melee_hit(f, 14.0, 220.0, true, 0.0, 2.8)
			f.action = ""
			return
	elif act in ["Hit", "GuardBreak", "ParryStagger", "Frozen"]:
		f.vel.x = move_toward(float(f.vel.x), 0.0, 18.0 * dt)
	else:
		# Friction during attacks + forward lunge impulse from WeaponMoves fwd_cm
		f.vel.x = move_toward(float(f.vel.x), 0.0, 24.0 * dt)

	# Fire queued hits at exact timing marks
	var fired: Array = f.action_hits_fired
	if fired.size() > 0:
		for h in fired:
			if not bool(h.fired) and t >= float(h.at):
				h.fired = true
				_execute_hit_def(f, h)

	# Queue next combo step
	if act in ["Combo", "AirAttack", "DodgeAttack"] and bool(inp.get("attack", false)) and t >= 0.08:
		f.action_combo_queued = true

	# Cancel window check
	if act in ["Combo", "AirAttack", "DodgeAttack"] and bool(f.action_combo_queued) and t >= dur * float(f.action_cancel_at):
		var w: Dictionary = weapon_by_key.get(str(f.weapon), {})
		var combo_list: Array = w.get("combo", [])
		var max_step := combo_list.size() if act == "Combo" else 3
		if int(f.action_step) + 1 < max_step:
			_start_action(f, act, int(f.action_step) + 1)
			return

	if act == "Combo" and bool(inp.get("dodge", false)) and t >= dur * 0.45:
		_start_action(f, "Dodge")
		return

	if t >= dur:
		f.action = ""
		f.action_time = 0.0
		f.action_step = 0
		f.action_hits_fired = []
		f.action_combo_queued = false

func _start_ultimate(f: Dictionary) -> void:
	f.ult = 0.0
	f.ult_armor_timer = float(rules.get("ultimate", {}).get("armor_seconds", 2.5))
	f.ult_hit_confirmed = false
	f["_ult_pending_refund"] = true
	f.guarding = false
	_start_action(f, "Ultimate")
	events.append({"type": "ultimate_start", "fighter": int(f.id), "weapon": str(f.weapon), "pos": f.pos})

func _start_action(f: Dictionary, act: String, step_idx := 0) -> void:
	var w: Dictionary = weapon_by_key.get(str(f.weapon), {})
	var timing: Dictionary = w.get("timing", {})
	var combo_list: Array = w.get("combo", [])
	var ranged := bool(w.get("ranged", false))
	var hits_def: Array = []

	f.action = act
	f.action_time = 0.0
	f.action_step = step_idx
	f.action_combo_queued = false
	f.guarding = false

	match act:
		"Combo":
			if step_idx < combo_list.size():
				var c: Dictionary = combo_list[step_idx]
				var raw_dur := float(c.get("dur", 0.65))
				f.action_dur = clampf(raw_dur * 0.56, 0.24, 0.58)
				f.action_cancel_at = 0.52
				var is_last := (step_idx == combo_list.size() - 1)
				var raw_hits: Array = c.get("hits", [0.18])
				for h_at in raw_hits:
					var scaled_at := clampf(float(h_at) / maxf(0.1, raw_dur) * float(f.action_dur), 0.05, float(f.action_dur) - 0.03)
					hits_def.append({"at": scaled_at, "fired": false, "damage": 14.0 if is_last else 8.0, "knock_cm": 220.0 if is_last else 55.0, "heavy": is_last, "lift": 0.0, "ranged": ranged, "shot_type": "normal"})
				var fwd_cm := float(c.get("fwd_cm", 30.0))
				f.vel.x = float(f.facing) * clampf(fwd_cm * 0.04, 1.2, 6.5)
				if str(f.weapon) == "Katana":
					f.echo_timer = 0.23
					events.append({"type": "katana_echo", "fighter": int(f.id), "is_draw": is_last})
			else:
				f.action_dur = 0.34
				hits_def.append({"at": 0.14, "fired": false, "damage": 8.0, "knock_cm": 50.0, "heavy": false, "lift": 0.0, "ranged": ranged, "shot_type": "normal"})
		"Heavy":
			var ht: Dictionary = timing.get("Heavy", {})
			f.action_dur = clampf(float(ht.get("dur", 0.9)) * 0.60, 0.42, 0.72)
			var h_armor := float(rules.get("heavy_armor_seconds", {}).get(str(f.weapon), 0.0))
			if h_armor > 0.0:
				f.heavy_armor_timer = h_armor
			var kscale := float(w.get("heavy_knock_scale", 1.0))
			hits_def.append({"at": float(f.action_dur) * 0.42, "fired": false, "damage": 16.0, "knock_cm": 210.0 * kscale, "heavy": true, "lift": 0.25, "ranged": ranged, "shot_type": "heavy"})
			f.vel.x = float(f.facing) * 3.8
			if str(f.weapon) == "Katana":
				f.echo_timer = 0.32
				events.append({"type": "katana_echo", "fighter": int(f.id), "is_draw": true})
		"Dodge":
			f.action_dur = 0.26
			f.invuln_timer = 0.22
			f.echo_timer = 0.26
			events.append({"type": "dodge", "fighter": int(f.id), "pos": f.pos, "facing": int(f.facing)})
		"DodgeAttack":
			f.action_dur = 0.34
			f.echo_timer = 0.24
			hits_def.append({"at": 0.14, "fired": false, "damage": 10.0, "knock_cm": 90.0, "heavy": false, "lift": 0.1, "ranged": ranged, "shot_type": "normal"})
			f.vel.x = float(f.facing) * 5.8
		"Dash":
			f.action_dur = 0.50
			f.echo_timer = 0.36
			hits_def.append({"at": 0.12, "fired": false, "damage": 6.0, "knock_cm": 60.0, "heavy": false, "lift": 0.0, "ranged": ranged, "shot_type": "normal"})
			hits_def.append({"at": 0.25, "fired": false, "damage": 6.0, "knock_cm": 60.0, "heavy": false, "lift": 0.0, "ranged": ranged, "shot_type": "normal"})
			hits_def.append({"at": 0.38, "fired": false, "damage": 12.0, "knock_cm": 260.0, "heavy": true, "lift": 0.35, "ranged": ranged, "shot_type": "heavy"})
			f.vel.x = float(f.facing) * 9.5
		"Float":
			f.action_dur = 0.42
			hits_def.append({"at": 0.18, "fired": false, "damage": 12.0, "knock_cm": 35.0, "heavy": false, "lift": 1.0, "ranged": false, "shot_type": "normal"})
			f.vel.x = float(f.facing) * 2.5
		"AirAttack":
			f.action_dur = 0.30
			f.action_cancel_at = 0.55
			f.vel.y = maxf(float(f.vel.y), 4.2 if step_idx < 2 else 2.2)
			var air_heavy := (step_idx == 2)
			hits_def.append({"at": 0.11, "fired": false, "damage": 12.0 if air_heavy else 7.0, "knock_cm": 200.0 if air_heavy else 45.0, "heavy": air_heavy, "lift": 0.2 if air_heavy else 0.35, "ranged": ranged, "shot_type": "normal"})
		"Plunge":
			f.action_dur = 1.4
			f.echo_timer = 0.40
		"Ultimate":
			f.action_dur = 1.05
			f.echo_timer = 0.85
			f.vel.x = float(f.facing) * 10.5
			if str(f.weapon) == "Katana":
				events.append({"type": "katana_echo", "fighter": int(f.id), "is_draw": true})
			# Multi-hit Katana Nova / weapon finisher (all bypass guard!)
			hits_def.append({"at": 0.18, "fired": false, "damage": 5.0, "knock_cm": 40.0, "heavy": false, "lift": 0.25, "ranged": ranged, "shot_type": "ult", "ult": true})
			hits_def.append({"at": 0.36, "fired": false, "damage": 5.0, "knock_cm": 40.0, "heavy": false, "lift": 0.25, "ranged": ranged, "shot_type": "ult", "ult": true})
			hits_def.append({"at": 0.54, "fired": false, "damage": 5.0, "knock_cm": 50.0, "heavy": false, "lift": 0.3, "ranged": ranged, "shot_type": "ult", "ult": true})
			hits_def.append({"at": 0.78, "fired": false, "damage": 18.0, "knock_cm": 360.0, "heavy": true, "lift": 0.55, "ranged": ranged, "shot_type": "ult_burst", "ult": true})

	f.action_hits_fired = hits_def
	events.append({"type": "action", "fighter": int(f.id), "action": act, "weapon": str(f.weapon), "step": step_idx})

func _execute_hit_def(f: Dictionary, h: Dictionary) -> void:
	var dmg := float(h.get("damage", 8.0))
	var knock_cm := float(h.get("knock_cm", 60.0))
	var heavy := bool(h.get("heavy", false))
	var lift := float(h.get("lift", 0.0))
	var is_ult := bool(h.get("ult", false))
	var wk := str(f.weapon)

	if wk == "Staff" and str(f.action) in ["Heavy", "Ultimate"]:
		vortices.append({
			"owner": int(f.id),
			"pos": f.pos + Vector2(float(f.facing) * 3.8, 1.0),
			"life": 0.95,
			"max_life": 0.95,
			"blew": false,
			"damage": 14.0 if is_ult else 10.0,
			"ult": is_ult,
		})
		events.append({"type": "vortex", "pos": f.pos + Vector2(float(f.facing) * 3.8, 1.0)})
		return

	if bool(h.get("ranged", false)):
		var spd := 22.0 if wk == "Pistol" else (18.0 if wk == "Bow" else 13.5)
		projectiles.append({
			"owner": int(f.id),
			"weapon": wk,
			"pos": f.pos + Vector2(float(f.facing) * 0.9, 1.15),
			"vel": Vector2(float(f.facing) * spd, 1.2 if wk == "Bow" else 0.0),
			"life": 1.6,
			"damage": dmg,
			"knock_cm": knock_cm,
			"heavy": heavy,
			"lift": lift,
			"ult": is_ult,
			"element": str(f.element),
			"radius": 0.55 if str(h.get("shot_type", "")) == "ult_burst" else 0.30,
		})
		events.append({"type": "projectile", "fighter": int(f.id), "weapon": wk, "pos": f.pos + Vector2(float(f.facing) * 0.9, 1.15)})
		return

	var w: Dictionary = weapon_by_key.get(wk, {})
	var reach := float(w.get("reach_m", 2.3)) + (1.4 if is_ult else 0.0)
	_fire_melee_hit(f, dmg, knock_cm, heavy, lift, reach, is_ult)

func _fire_melee_hit(attacker: Dictionary, dmg: float, knock_cm: float, heavy: bool, lift: float, reach: float, is_ult := false) -> void:
	var apos: Vector2 = attacker.pos
	events.append({"type": "slash", "fighter": int(attacker.id), "weapon": str(attacker.weapon), "pos": apos + Vector2(float(attacker.facing) * reach * 0.5, 1.0), "facing": int(attacker.facing), "heavy": heavy, "ult": is_ult})
	for target in fighters:
		if int(target.id) == int(attacker.id) or not bool(target.alive):
			continue
		var dx := float(target.pos.x) - apos.x
		var dy := absf(float(target.pos.y) - apos.y)
		if dy > 2.2:
			continue
		var in_front := (dx * float(attacker.facing)) >= -0.45 and absf(dx) <= reach
		if not in_front:
			continue
		apply_direct_hit(int(attacker.id), int(target.id), dmg, knock_cm, heavy, lift, is_ult, int(attacker.facing))

# Authoritative hit resolution (also called directly by NM Impact Lab & unit tests).
# Returns dictionary summarizing exact deterministic outcome.
func apply_direct_hit(attacker_id: int, target_id: int, dmg: float, knock_cm: float, heavy: bool, lift := 0.0, is_ult := false, hit_dir := 0) -> Dictionary:
	var target: Dictionary = fighters[target_id]
	var attacker: Dictionary = fighters[attacker_id] if attacker_id >= 0 and attacker_id < fighters.size() else {}
	if not bool(target.alive):
		return {"result": "dead"}
	if float(target.invuln_timer) > 0.0 and not is_ult:
		events.append({"type": "evade", "fighter": target_id, "pos": target.pos})
		return {"result": "invuln"}

	var dir := hit_dir
	if dir == 0:
		if not attacker.is_empty():
			dir = 1 if float(target.pos.x) >= float(attacker.pos.x) else -1
		else:
			dir = -int(target.facing)

	# Front-only guard check: attack direction must oppose target facing (from target's front)
	var from_front := (dir == -int(target.facing))
	var gcfg: Dictionary = rules.get("guard", {})
	var kcfg: Dictionary = rules.get("knockback", {})
	var ucfg: Dictionary = rules.get("ultimate", {})

	if bool(target.guarding) and from_front and not is_ult:
		var now_t := float(sim_tick) * FIXED_DT
		var parry_win := float(gcfg.get("parry_window_seconds", 0.16))
		if (now_t - float(target.guard_press_time)) <= parry_win:
			# Just Parry: zero damage, stagger attacker!
			target.parry_flash_timer = 0.28
			if not attacker.is_empty():
				attacker.action = "ParryStagger"
				attacker.action_time = 0.0
				attacker.action_dur = 0.55
				attacker.action_hits_fired = []
				attacker.vel.x = float(-dir) * 2.5
			hitstop_timer = maxf(hitstop_timer, 0.09)
			events.append({"type": "just_parry", "target": target_id, "attacker": attacker_id, "pos": target.pos + Vector2(0.0, 1.1)})
			return {"result": "parry", "damage": 0.0, "slide_m": 0.0}

		var meter_loss := dmg * (float(gcfg.get("heavy_multiplier", 2.0)) if heavy else 1.0)
		target.guard_meter = maxf(0.0, float(target.guard_meter) - meter_loss)
		if float(target.guard_meter) <= 0.0:
			# Guard Break! 0.925m / 0.52s slide + 2.0s lock + full hit damage
			target.guarding = false
			target.guard_break_timer = float(gcfg.get("break_lock_seconds", 2.0))
			target.action = "GuardBreak"
			target.action_time = 0.0
			target.action_dur = 0.85
			target.action_hits_fired = []
			var break_m := float(kcfg.get("guard_break_slide_m", 0.925))
			var break_s := float(kcfg.get("guard_break_slide_seconds", 0.52))
			_start_slide(target, float(dir), break_m, break_s)
			target.hp = maxf(0.0, float(target.hp) - dmg)
			target.last_slide_m = break_m
			target.last_guard_chip = dmg
			hitstop_timer = maxf(hitstop_timer, 0.09)
			_credit_hit(attacker, target, dmg, is_ult)
			events.append({"type": "guard_break", "target": target_id, "attacker": attacker_id, "dir": dir, "strength": 1.35, "pos": target.pos + Vector2(0.0, 1.1)})
			if float(target.hp) <= 0.0:
				_ko_fighter(target, "hp")
			return {"result": "guard_break", "damage": dmg, "slide_m": break_m}

		# Standard Guard Block: exact 8% chip damage, zero slide/knockback/hitstun
		var chip := dmg * float(gcfg.get("chip_ratio", 0.08))
		target.hp = maxf(1.0, float(target.hp) - chip)
		target.last_slide_m = 0.0
		target.last_guard_chip = chip
		hitstop_timer = maxf(hitstop_timer, 0.04)
		_credit_hit(attacker, target, chip, is_ult)
		events.append({"type": "guard_hit", "target": target_id, "attacker": attacker_id, "dir": dir, "heavy": heavy, "strength": 0.48 if heavy else 0.30, "pos": target.pos + Vector2(0.0, 1.1)})
		return {"result": "guard", "damage": chip, "slide_m": 0.0}

	# Open hit (or rear hit bypassing guard, or Ultimate bypassing guard)
	target.hp = maxf(0.0, float(target.hp) - dmg)
	var has_armor := float(target.ult_armor_timer) > 0.0 or float(target.heavy_armor_timer) > 0.0
	var slide_m := 0.0
	if not has_armor:
		var loss_ratio := clampf(1.0 - float(target.hp) / maxf(1.0, float(target.max_hp)), 0.0, 1.0)
		var growth := 1.0 + loss_ratio * float(kcfg.get("knock_growth", 0.95))
		var base_slide := float(kcfg.get("normal_slide_m", 0.36))
		if heavy:
			slide_m = base_slide * maxf(1.4, knock_cm / 110.0) * growth
			_start_slide(target, float(dir), minf(slide_m, 3.6), 0.30)
			if lift > 0.0 or knock_cm >= 180.0:
				target.vel.y = maxf(float(target.vel.y), 5.5 + lift * 6.5)
				target.grounded = false
		else:
			slide_m = base_slide * clampf(knock_cm / 45.0, 0.85, 1.25)
			_start_slide(target, float(dir), slide_m, float(kcfg.get("normal_slide_seconds", 0.24)))
			if lift > 0.5:
				target.vel.y = 10.8 * lift
				target.grounded = false
		target.action = "Hit"
		target.action_time = 0.0
		target.action_dur = 0.34 if heavy else 0.24
		target.action_hits_fired = []
		target.guarding = false

	target.last_slide_m = slide_m
	hitstop_timer = maxf(hitstop_timer, 0.07 if heavy or is_ult else 0.038)
	_credit_hit(attacker, target, dmg, is_ult)

	# Elemental status procs
	var elem := str(attacker.get("element", "")) if not attacker.is_empty() else ""
	if elem != "":
		var ecfg: Dictionary = rules.get("elements", {})
		var proc_chance := 1.0 if heavy or is_ult else float(ecfg.get("proc_chance", 0.20))
		if rng.randf() <= proc_chance:
			_apply_element(attacker_id, target, elem)

	events.append({
		"type": "hit",
		"target": target_id,
		"attacker": attacker_id,
		"dir": dir,
		"damage": dmg,
		"heavy": heavy,
		"ult": is_ult,
		"strength": 1.15 if heavy or is_ult else 0.78,
		"pos": target.pos + Vector2(0.0, 1.1),
	})

	if float(target.hp) <= 0.0:
		_ko_fighter(target, "hp")

	return {"result": "hit", "damage": dmg, "slide_m": slide_m, "from_front": from_front}

func _apply_element(attacker_id: int, target: Dictionary, elem: String) -> void:
	var ecfg: Dictionary = rules.get("elements", {})
	match elem:
		"frost":
			if float(target.frost_immune_timer) <= 0.0:
				var fc: Dictionary = ecfg.get("frost", {})
				target.frost_timer = float(fc.get("duration_s", 1.6))
				target.frost_immune_timer = float(fc.get("immune_s", 2.0))
				events.append({"type": "elem_proc", "element": "frost", "target": int(target.id), "pos": target.pos + Vector2(0.0, 1.0)})
		"burn":
			var bc: Dictionary = ecfg.get("burn", {})
			target.burn_timer = float(bc.get("duration_s", 3.0))
			target.burn_tick_timer = float(bc.get("tick_s", 0.5))
			events.append({"type": "elem_proc", "element": "burn", "target": int(target.id), "pos": target.pos + Vector2(0.0, 1.0)})
		"shock":
			var sc: Dictionary = ecfg.get("shock", {})
			target.shock_timer = float(sc.get("stun_s", 0.30))
			var chain_r := float(sc.get("chain_radius_m", 4.0))
			var chain_dmg := float(sc.get("chain_damage", 6.0))
			var arcs: Array = []
			for other in fighters:
				if int(other.id) == int(target.id) or int(other.id) == attacker_id or not bool(other.alive):
					continue
				if (other.pos as Vector2).distance_to(target.pos) <= chain_r:
					other.hp = maxf(1.0, float(other.hp) - chain_dmg)
					arcs.append([target.pos + Vector2(0.0, 1.1), other.pos + Vector2(0.0, 1.1)])
			events.append({"type": "elem_proc", "element": "shock", "target": int(target.id), "pos": target.pos + Vector2(0.0, 1.0), "arcs": arcs})

func _credit_hit(attacker: Dictionary, target: Dictionary, dmg: float, is_ult: bool) -> void:
	var ucfg: Dictionary = rules.get("ultimate", {})
	target.ult = minf(100.0, float(target.ult) + dmg * float(ucfg.get("gain_on_taken", 0.5)))
	if not attacker.is_empty():
		target.last_hit_by = int(attacker.id)
		target.last_hit_timer = float(rules.get("kill_window_seconds", 5.0))
		attacker.combo_count = int(attacker.combo_count) + 1
		attacker.combo_reset_timer = 1.65
		if not is_ult:
			attacker.ult = minf(100.0, float(attacker.ult) + dmg * float(ucfg.get("gain_on_hit", 0.9)))
		else:
			attacker.ult_hit_confirmed = true

func _start_slide(f: Dictionary, dir: float, dist_m: float, dur_s: float) -> void:
	f.slide_active = true
	f.slide_dir = 1.0 if dir >= 0.0 else -1.0
	f.slide_dist = dist_m
	f.slide_dur = maxf(0.05, dur_s)
	f.slide_elapsed = 0.0
	f.slide_applied = 0.0

func _ko_fighter(f: Dictionary, reason: String) -> void:
	if not bool(f.alive):
		return
	f.alive = false
	f.deaths = int(f.deaths) + 1
	f.respawn_timer = float(rules.get("respawn_seconds", 2.7))
	var killer := int(f.last_hit_by)
	if killer >= 0 and killer < fighters.size() and killer != int(f.id):
		fighters[killer].kos = int(fighters[killer].kos) + 1
	events.append({"type": "ko", "fighter": int(f.id), "killer": killer, "reason": reason, "pos": f.pos})

func _respawn_fighter(f: Dictionary) -> void:
	var spawns: Array = stage_data.get("duel_spawns" if fighters.size() == 2 else "spawns", [])
	var sp: Dictionary = spawns[int(f.id) % max(1, spawns.size())] if not spawns.is_empty() else {"x": 0.0, "y": 1.0, "facing": 1}
	f.alive = true
	f.pos = Vector2(float(sp.get("x", 0.0)), float(sp.get("y", 0.0)) + 0.5)
	f.vel = Vector2.ZERO
	f.facing = int(sp.get("facing", 1))
	f.grounded = false
	f.jumps_left = 2
	f.hp = float(f.max_hp)
	f.guard_meter = float(f.guard_max)
	f.guard_break_timer = 0.0
	f.guarding = false
	f.action = ""
	f.slide_active = false
	f.invuln_timer = float(rules.get("spawn_guard_seconds", 1.5))
	f.frost_timer = 0.0
	f.burn_timer = 0.0
	f.shock_timer = 0.0
	events.append({"type": "respawn", "fighter": int(f.id), "pos": f.pos})

func _tick_projectiles(dt: float) -> void:
	for i in range(projectiles.size() - 1, -1, -1):
		var p: Dictionary = projectiles[i]
		p.life = float(p.life) - dt
		if str(p.weapon) == "Bow":
			p.vel.y -= 9.5 * dt
		p.pos = (p.pos as Vector2) + (p.vel as Vector2) * dt
		var hit_any := false
		for target in fighters:
			if int(target.id) == int(p.owner) or not bool(target.alive):
				continue
			var tcenter := (target.pos as Vector2) + Vector2(0.0, 1.0)
			if tcenter.distance_to(p.pos) <= float(p.radius) + 0.65:
				var dir := 1 if float(p.vel.x) >= 0.0 else -1
				apply_direct_hit(int(p.owner), int(target.id), float(p.damage), float(p.knock_cm), bool(p.heavy), float(p.lift), bool(p.ult), dir)
				hit_any = true
				break
		if hit_any or float(p.life) <= 0.0 or absf(float(p.pos.x)) > 26.0:
			projectiles.remove_at(i)

func _tick_vortices(dt: float) -> void:
	for i in range(vortices.size() - 1, -1, -1):
		var v: Dictionary = vortices[i]
		v.life = float(v.life) - dt
		var center: Vector2 = v.pos
		for f in fighters:
			if int(f.id) == int(v.owner) or not bool(f.alive):
				continue
			var d := center - (f.pos as Vector2)
			if d.length() <= 4.5:
				if float(v.life) > 0.25:
					f.pos = (f.pos as Vector2) + d.normalized() * 3.8 * dt
				elif not bool(v.blew):
					apply_direct_hit(int(v.owner), int(f.id), float(v.damage), 260.0, true, 0.4, bool(v.ult), 1 if float(f.pos.x) >= center.x else -1)
		if float(v.life) <= 0.25:
			v.blew = true
		if float(v.life) <= 0.0:
			vortices.remove_at(i)

func _tick_pickups(dt: float) -> void:
	for pk in pickups:
		if not bool(pk.active):
			pk.respawn_timer = float(pk.respawn_timer) - dt
			if float(pk.respawn_timer) <= 0.0:
				pk.active = true
			continue
		for f in fighters:
			if not bool(f.alive):
				continue
			if ((f.pos as Vector2) + Vector2(0.0, 0.9)).distance_to(pk.pos) <= 1.15:
				f.element = str(pk.element)
				f.element_timer = 14.0
				pk.active = false
				pk.respawn_timer = 12.0
				events.append({"type": "pickup", "fighter": int(f.id), "element": str(pk.element), "pos": pk.pos})
				break

func _resolve_stage_collision(prev_y: float, pos: Vector2, vel: Vector2, drop_through: bool) -> float:
	if vel.y > 0.0:
		return INF
	var best_y := INF
	var floor_d: Dictionary = stage_data.get("floor", {})
	var f_hw := float(floor_d.get("width", 20.0)) * 0.5
	var f_y := float(floor_d.get("y", 0.0))
	if absf(pos.x) <= f_hw + 0.35 and prev_y >= f_y - 0.12 and pos.y <= f_y:
		best_y = f_y

	for il in stage_data.get("islands", []):
		var ihw := float(il.get("width", 3.0)) * 0.5
		var ix := float(il.get("x", 0.0))
		var iy := float(il.get("y", 0.0))
		if absf(pos.x - ix) <= ihw + 0.35 and prev_y >= iy - 0.12 and pos.y <= iy:
			if best_y == INF or iy > best_y:
				best_y = iy

	if not drop_through:
		for pl in stage_data.get("platforms", []):
			var phw := float(pl.get("width", 3.6)) * 0.5
			var px := float(pl.get("x", 0.0))
			var py := float(pl.get("y", 1.5))
			if absf(pos.x - px) <= phw + 0.3 and prev_y >= py - 0.15 and pos.y <= py:
				if best_y == INF or py > best_y:
					best_y = py
	return best_y

func _bot_input(f: Dictionary, dt: float) -> Dictionary:
	var out := {"move": 0.0, "jump": false, "drop": false, "attack": false, "heavy": false, "dodge": false, "float": false, "guard": false, "ult": false}
	if not bool(f.alive):
		return out
	f.ai_ult_cd = maxf(0.0, float(f.ai_ult_cd) - dt)
	f.ai_think_timer = float(f.ai_think_timer) - dt

	# Recover back onto main deck if near/off cliff
	var floor_hw := float(stage_data.get("floor", {}).get("width", 20.0)) * 0.5 - 1.2
	if absf(float(f.pos.x)) > floor_hw or float(f.pos.y) < -0.5:
		out.move = -signf(float(f.pos.x))
		if int(f.jumps_left) > 0 and float(f.vel.y) < 1.0:
			out.jump = true
		return out

	# Pick nearest alive opponent
	var target: Dictionary = {}
	var best_d := INF
	for other in fighters:
		if int(other.id) == int(f.id) or not bool(other.alive):
			continue
		var d := (other.pos as Vector2).distance_to(f.pos)
		if d < best_d:
			best_d = d
			target = other
	if target.is_empty():
		return out

	var dx := float(target.pos.x) - float(f.pos.x)
	var dy := float(target.pos.y) - float(f.pos.y)
	var w: Dictionary = weapon_by_key.get(str(f.weapon), {})
	var reach := float(w.get("reach_m", 2.4))
	var ranged := bool(w.get("ranged", false))

	if ranged:
		if absf(dx) < 4.0:
			out.move = -signf(dx)
		elif absf(dx) > 9.5:
			out.move = signf(dx)
		else:
			f.facing = 1 if dx >= 0.0 else -1
			out.attack = (rng.randf() < 0.06)
	else:
		if absf(dx) > reach * 0.78:
			out.move = signf(dx)
		else:
			f.facing = 1 if dx >= 0.0 else -1
			if float(f.ult) >= 100.0 and float(f.ai_ult_cd) <= 0.0:
				out.ult = true
				f.ai_ult_cd = 12.0
			elif str(target.action) != "" and rng.randf() < 0.04 and float(f.guard_meter) > 16.0:
				f.ai_guard = true
			elif f.ai_think_timer <= 0.0:
				f.ai_think_timer = 0.24 + rng.randf() * 0.22
				f.ai_guard = false
				var roll := rng.randf()
				if roll < 0.52:
					out.attack = true
				elif roll < 0.72:
					out.heavy = true
				elif roll < 0.84:
					out.float = true
				elif roll < 0.94:
					out.dodge = true
				else:
					out.guard = true

	if dy > 1.35 and int(f.jumps_left) > 0 and rng.randf() < 0.06:
		out.jump = true
	if bool(f.ai_guard) and absf(dx) < reach + 1.0:
		out.guard = true
	return out

func _finish_round() -> void:
	match_state = "result"
	result_timer = float(rules.get("result_seconds", 7.0))
	var best_score := -999999.0
	for f in fighters:
		var score := float(f.kos) * 100.0 - float(f.deaths) * 35.0 + float(f.hp)
		if score > best_score:
			best_score = score
			winner_id = int(f.id)
	events.append({"type": "result", "winner": winner_id})
