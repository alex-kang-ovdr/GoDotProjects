extends SceneTree

# Headless verification suite for SuperSmash | Over Smash x MotionStudio.
# Run with:
#   godot --headless --fixed-fps 60 --path forge/Templates/super-smash --script res://tests/verify_supersmash.gd

const CombatSim = preload("res://scripts/combat_sim.gd")
const FighterRig = preload("res://scripts/fighter_rig.gd")
const MotionGraphRuntime = preload("res://addons/motion_studio_core/motion_graph_runtime.gd")

var _failures: Array[String] = []

func _assert(cond: bool, msg: String) -> void:
	if not cond:
		_failures.append(msg)
		push_error("ASSERT FAIL: " + msg)

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var sim := CombatSim.new()
	_assert(sim.load_data("res://data"), "data/*.json must load cleanly")
	_assert(sim.weapon_order.size() == 13, "Expected 13 Over Smash weapons, got %d" % sim.weapon_order.size())

	# 1. Verify MotionStudio autoload providers registered on motion_studio_features
	var ids := {}
	for node in get_nodes_in_group("motion_studio_features"):
		if node.has_method("describe"):
			var d: Dictionary = node.describe()
			_assert(int(d.get("api", 0)) == 1, "Provider API must be 1")
			ids[str(d.get("id", ""))] = true
	for req in ["nm", "kawaii", "ezcloth"]:
		_assert(ids.has(req), "Missing MotionStudio provider: %s (found: %s)" % [req, str(ids.keys())])

	# 2. Verify DuelImpact & KatanaEcho MotionGraph loading and transitions
	var g := MotionGraphRuntime.new()
	_assert(g.load_graphs("res://data/motion_graphs"), "DuelImpact & KatanaEcho graphs must load")
	_assert(g.duel_state == "Idle", "DuelImpact initial state should be Idle, got %s" % g.duel_state)
	g.trigger_duel_push()
	_assert(g.duel_state == "React", "DuelImpact should transition to React on NM.Push")
	for _i in 20:
		g.step(1.0 / 60.0)
	_assert(g.duel_state == "Idle", "DuelImpact should recover to Idle after 0.24s, got %s" % g.duel_state)
	g.trigger_katana_echo(false)
	_assert(g.katana_state == "Cut", "KatanaEcho should enter Cut")
	g.trigger_katana_echo(true)
	_assert(g.katana_state == "Draw", "KatanaEcho should transition Cut -> Draw")
	for _i in 25:
		g.step(1.0 / 60.0)
	_assert(g.katana_state == "Recover", "KatanaEcho should transition Draw -> Recover, got %s" % g.katana_state)

	# 3. Verify all 13 weapons execute combo / heavy / ultimate cleanly
	sim.start_match("duel", 12345, true)
	for wk in sim.weapon_order:
		sim.swap_weapon(0, wk, true)
		_assert(str(sim.fighters[0].weapon) == wk, "Weapon swap failed for " + wk)
		sim.fighters[0].pos = Vector2(0.0, 0.0)
		sim.fighters[0].facing = 1
		sim.fighters[1].pos = Vector2(1.5, 0.0)
		sim.fighters[1].hp = 100.0
		sim.fighters[1].invuln_timer = 0.0
		sim.fighters[0].invuln_timer = 0.0
		sim.fighters[0].ult = 100.0
		sim.step(CombatSim.FIXED_DT, {"attack": true})
		for _t in 10:
			sim.step(CombatSim.FIXED_DT, {})
		sim.fighters[0].action = ""
		sim.step(CombatSim.FIXED_DT, {"heavy": true})
		for _t in 10:
			sim.step(CombatSim.FIXED_DT, {})
		sim.fighters[0].action = ""
		sim.step(CombatSim.FIXED_DT, {"ult": true})
		_assert(float(sim.fighters[0].ult) == 0.0, "Ultimate must spend gauge for " + wk)
		_assert(float(sim.fighters[0].ult_armor_timer) > 0.0, "Ultimate must grant super armor for " + wk)

	# 4. Verify Guard 8% chip, front-only, rear bypass, 2x heavy wear, 0.925m break & 2.0s lock
	sim.start_match("nm_lab", 777, true)
	sim.fighters[0].invuln_timer = 0.0
	sim.fighters[1].invuln_timer = 0.0
	sim.fighters[0].pos = Vector2(-1.15, 0.0)
	sim.fighters[1].pos = Vector2(1.15, 0.0)
	sim.fighters[1].facing = -1
	sim.fighters[1].guarding = true
	sim.fighters[1].guard_press_time = -10.0 # Skip JustParry window
	var r_chip := sim.apply_direct_hit(0, 1, 10.0, 50.0, false, 0.0, false, 1)
	_assert(str(r_chip.result) == "guard", "Front hit while guarding should guard")
	_assert(absf(float(r_chip.damage) - 0.8) < 0.001, "Expected 8%% chip (0.8), got %s" % str(r_chip.damage))
	_assert(absf(float(sim.fighters[1].guard_meter) - 30.0) < 0.001, "Expected guard meter 30.0, got %s" % str(sim.fighters[1].guard_meter))
	_assert(float(r_chip.slide_m) == 0.0, "Guarded hit must have 0 slide")

	# Rear hit bypasses guard
	var r_rear := sim.apply_direct_hit(0, 1, 10.0, 50.0, false, 0.0, false, -1)
	_assert(str(r_rear.result) == "hit", "Rear hit must bypass guard")

	# Heavy hit applies 2x guard wear and breaks guard with exact 0.925m slide + 2.0s lock
	sim.fighters[1].guarding = true
	sim.fighters[1].guard_press_time = -10.0
	sim.fighters[1].guard_meter = 30.0
	sim.fighters[1].action = ""
	sim.fighters[1].hp = 100.0
	sim.fighters[1].pos = Vector2(1.15, 0.0)
	var r_break := sim.apply_direct_hit(0, 1, 16.0, 220.0, true, 0.0, false, 1)
	_assert(str(r_break.result) == "guard_break", "Heavy hit (32 wear > 30 meter) must break guard")
	_assert(absf(float(r_break.slide_m) - 0.925) < 0.001, "Guard break slide must be 0.925m")
	_assert(float(sim.fighters[1].guard_break_timer) >= 1.9, "Guard break lock must be ~2.0s")
	for _t in 36:
		sim.step(CombatSim.FIXED_DT, {})
	_assert(absf(float(sim.fighters[1].pos.x) - (1.15 + 0.925)) < 0.02, "Guard break slide X mismatch: %f" % float(sim.fighters[1].pos.x))

	# 5. Just Parry test
	sim.start_match("nm_lab", 888, true)
	sim.fighters[0].invuln_timer = 0.0
	sim.fighters[1].invuln_timer = 0.0
	sim.fighters[1].facing = -1
	sim.fighters[1].guarding = true
	sim.fighters[1].guard_press_time = float(sim.sim_tick) * CombatSim.FIXED_DT
	var r_parry := sim.apply_direct_hit(0, 1, 12.0, 80.0, false, 0.0, false, 1)
	_assert(str(r_parry.result) == "parry", "Fresh guard must trigger Just Parry")
	_assert(str(sim.fighters[0].action) == "ParryStagger", "Attacker must stagger on Just Parry")

	# 6. NM ON vs NM OFF Determinism (authoritative combat outcomes MUST be bit-identical!)
	var out_on := _run_nm_determinism_trial(true)
	var out_off := _run_nm_determinism_trial(false)
	_assert(out_on.hp == out_off.hp, "NM ON/OFF HP mismatch: %f vs %f" % [out_on.hp, out_off.hp])
	_assert(out_on.guard == out_off.guard, "NM ON/OFF guard mismatch")
	_assert(out_on.pos_x == out_off.pos_x, "NM ON/OFF pos_x mismatch: %f vs %f" % [out_on.pos_x, out_off.pos_x])
	_assert(out_on.pos_y == out_off.pos_y, "NM ON/OFF pos_y mismatch")
	_assert(out_on.kos == out_off.kos, "NM ON/OFF KOs mismatch")
	_assert(float(out_on.nm_peak) > 0.01, "NM ON must produce measurable physical reaction peak, got %f" % float(out_on.nm_peak))
	_assert(float(out_off.nm_peak) == 0.0, "NM OFF must have 0 physical reaction peak")

	# 7. Elemental status effects & Ultimate guard bypass
	sim.start_match("duel", 999, true)
	sim.fighters[0].invuln_timer = 0.0
	sim.fighters[1].invuln_timer = 0.0
	sim.fighters[0].element = "frost"
	sim.apply_direct_hit(0, 1, 10.0, 100.0, true, 0.0, false, 1)
	_assert(float(sim.fighters[1].frost_timer) > 0.0, "Heavy frost hit must freeze target")
	sim.fighters[0].element = "burn"
	sim.apply_direct_hit(0, 1, 10.0, 100.0, true, 0.0, false, 1)
	_assert(float(sim.fighters[1].burn_timer) > 0.0, "Heavy burn hit must ignite target")
	sim.fighters[0].element = "shock"
	sim.apply_direct_hit(0, 1, 10.0, 100.0, true, 0.0, false, 1)
	_assert(float(sim.fighters[1].shock_timer) > 0.0, "Heavy shock hit must stun target")
	sim.fighters[1].guarding = true
	sim.fighters[1].guard_press_time = -10.0
	sim.fighters[1].facing = -1
	var r_ult := sim.apply_direct_hit(0, 1, 18.0, 320.0, true, 0.4, true, 1)
	_assert(str(r_ult.result) == "hit", "Ultimate must bypass guard")

	# 8. Cliff KO + Respawn + 1.5s spawn invulnerability + 180-frame 4P BrawlBot match
	sim.start_match("nm_lab", 488814, true)
	sim.fighters[0].pos = Vector2(0.0, -10.0)
	sim.step(CombatSim.FIXED_DT, {})
	_assert(not bool(sim.fighters[0].alive), "Fighter below FALL_Y must KO")
	for _t in 175:
		sim.step(CombatSim.FIXED_DT, {})
	_assert(bool(sim.fighters[0].alive), "Fighter must respawn after 2.7s")
	_assert(float(sim.fighters[0].invuln_timer) > 0.5, "Respawned fighter must have spawn invulnerability")

	sim.start_match("brawl", 488814, true)
	for _t in 180:
		sim.step(CombatSim.FIXED_DT, {"move": 0.4 if _t < 90 else -0.4, "attack": _t % 20 == 0})
	_assert(sim.fighters.size() == 4, "4P Brawl must simulate all 4 fighters")

	if _failures.is_empty():
		print("SUPERSMASH_VERIFY_OK weapons=%d providers=%d nm_peak=%.3f" % [sim.weapon_order.size(), ids.size(), float(out_on.nm_peak)])
		quit(0)
	else:
		print("SUPERSMASH_VERIFY_FAILED count=%d" % _failures.size())
		quit(1)

func _run_nm_determinism_trial(nm_on: bool) -> Dictionary:
	var sim := CombatSim.new()
	sim.load_data("res://data")
	sim.start_match("nm_lab", 20261220, true)
	sim.fighters[0].invuln_timer = 0.0
	sim.fighters[1].invuln_timer = 0.0
	sim.fighters[1].facing = -1
	var rig := FighterRig.new()
	root.add_child(rig)
	rig.setup(1, Color("fb923c"), sim.weapon_by_key, "SwordShield")
	rig.nm_enabled = nm_on
	rig.sync(sim.fighters[1], CombatSim.FIXED_DT)

	sim.apply_direct_hit(0, 1, 14.0, 160.0, true, 0.0, false, 1)
	rig.trigger_nm_hit(1, 1.15, false)
	for _t in 45:
		sim.step(CombatSim.FIXED_DT, {})
		rig.sync(sim.fighters[1], CombatSim.FIXED_DT)

	var res := {
		"hp": float(sim.fighters[1].hp),
		"guard": float(sim.fighters[1].guard_meter),
		"pos_x": float(sim.fighters[1].pos.x),
		"pos_y": float(sim.fighters[1].pos.y),
		"kos": int(sim.fighters[0].kos),
		"nm_peak": float(rig.telemetry().get("nm_peak_rad", 0.0)),
	}
	rig.queue_free()
	return res
