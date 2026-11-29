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


func test() -> void:
	# 1. Verify reverse-engineered logic_trace.json & dll_mechanics.json load cleanly
	var trace = JSON.parse_string(FileAccess.get_file_as_string("res://data/logic_trace.json"))
	_check(trace is Dictionary and trace.get("methods", []).size() >= 150, "expanded logic_trace.json traces >= 150 Cosmoteer.dll methods")
	var mech := CombatSystems.get_dll_mechanics()
	_check(not mech.is_empty() and int(mech.get("traced_methods", 0)) >= 150, "dll_mechanics.json v9 loads reverse-engineered constants")

	# 2. BulletPenetratingHit: exact projectile penetration & part resistance
	_check(is_equal_approx(CombatSystems.projectile_penetration("cannon"), 5.0), "medium cannon penetration == 5.0")
	_check(is_equal_approx(CombatSystems.projectile_penetration("cannon_large"), 7.0), "large cannon penetration == 7.0")
	_check(is_equal_approx(CombatSystems.projectile_penetration("cannon_deck"), 9.0), "deck cannon penetration == 9.0")
	_check(is_equal_approx(CombatSystems.projectile_penetration("railgun", 1.5), 22.5), "railgun penetration scales with accelerator multiplier")
	_check(is_equal_approx(CombatSystems.part_penetration_resistance("cosmoteer.armor"), 7.0), "armor penetration resistance == 7.0")
	_check(is_equal_approx(CombatSystems.part_penetration_resistance("cosmoteer.ion_beam_prism"), 100.0), "ion prism penetration resistance == 100.0")
	_check(CombatSystems.projectile_penetration("cannon") < CombatSystems.part_penetration_resistance("cosmoteer.armor"), "armor stops medium cannon penetration")
	_check(CombatSystems.projectile_penetration("railgun") > CombatSystems.part_penetration_resistance("cosmoteer.armor"), "railgun penetrates armor")

	# 3. IonEnergyStorage / ion_beam_prism: exact 0.75^k combining curve
	var c2 := CombatSystems.combine_ion_beams([1.0, 1.0])
	var c3 := CombatSystems.combine_ion_beams([1.0, 1.0, 1.0])
	_check(absf(c2 - 1.75) < 0.001, "2 combined ion beams equal 1.75 (0.75^k): %.4f" % c2)
	_check(absf(c3 - 2.3125) < 0.001, "3 combined ion beams equal 2.3125 (0.75^k): %.4f" % c3)

	# 4. Reactor Meltdown blast & ShipPhysics impulse & AIValueTargeterModule
	var design := ShipDesign.new()
	design.starter()
	var battle := ShipBattle.new()
	_check(battle.start(design), "starter duel starts for DLL mechanics test")

	# AIValueTargeterModule ranks bridge/reactor above corridor
	var best_uid := CombatSystems.choose_value_target(battle.enemy, Vector2(battle.player.position))
	_check(best_uid >= 0 and battle.enemy.parts.has(best_uid), "AIValueTargeterModule selects valid target part")
	var best_id := str(battle.enemy.parts[best_uid].id)
	_check(CombatSystems.is_bridge(best_id) or CombatSystems.is_reactor(best_id) or CombatSystems.is_weapon(best_id), "AIValueTargeterModule prioritizes high-value module: " + best_id)

	# ShipPhysics impulse transfer
	var v_before := Vector2(battle.enemy.velocity)
	CombatSystems.apply_hit_impulse(battle.enemy, Vector2.RIGHT, 4000.0, "railgun_scale")
	_check(Vector2(battle.enemy.velocity).x > v_before.x + 0.05, "ShipPhysics hit impulse pushes enemy hull")

	# Reactor Meltdown blast triggers when reactor is destroyed
	var reactor_uids: Array = battle.enemy.ids.get(CombatSystems.REACTOR_SMALL, [])
	_check(not reactor_uids.is_empty(), "enemy ship has reactor_small for meltdown test")
	if not reactor_uids.is_empty():
		var ruid: int = int(reactor_uids[0])
		var rpos := ShipBattle.part_world(battle.enemy, ruid)
		battle.enemy.parts[ruid].hp = 0.0
		battle._on_part_destroyed(battle.enemy, ruid, "player", ruid, rpos)
		var saw_meltdown := false
		for ev in battle.events:
			if str(ev.get("kind", "")) == "blast" and str(ev.get("blast_kind", "")) == "meltdown":
				saw_meltdown = true
				break
		_check(saw_meltdown, "destroying reactor triggers Cosmoteer reactor meltdown blast event")

	# 5. DirectionalCrewSpeeds: conveyor Up=2.0, Side=0.75, Down=0.25 + fire slowdown
	var conv_up := {"id": CombatSystems.CONVEYOR, "rotation": 0, "walk_factor": 2.0, "fire": 0.0}
	_check(is_equal_approx(CombatSystems.crew_step_speed_factor(conv_up, Vector2i.UP), 2.0), "conveyor forward speed == 2.0")
	_check(is_equal_approx(CombatSystems.crew_step_speed_factor(conv_up, Vector2i.RIGHT), 0.75), "conveyor sideways speed == 0.75")
	_check(is_equal_approx(CombatSystems.crew_step_speed_factor(conv_up, Vector2i.DOWN), 0.25), "conveyor backward speed == 0.25")
	var conv_right := {"id": CombatSystems.CONVEYOR, "rotation": 1, "walk_factor": 2.0, "fire": 0.0}
	_check(is_equal_approx(CombatSystems.crew_step_speed_factor(conv_right, Vector2i.RIGHT), 2.0), "rotated conveyor forward speed == 2.0")
	var burning_room := {"id": "cosmoteer.corridor", "rotation": 0, "walk_factor": 1.0, "fire": 1.0}
	_check(CombatSystems.crew_step_speed_factor(burning_room, Vector2i.RIGHT) < 0.3, "active fire slows crew movement to 0.2x")

	# 6. StructureContiguityManager: destroying connecting part severs isolated wing
	var d_sev := ShipDesign.new()
	d_sev.starter()
	var b_sev := ShipBattle.new()
	_check(b_sev.start(d_sev), "severing test duel starts")
	var mass_before := float(b_sev.player.mass)
	# Kill every cell adjacent to the nose laser (leaving laser alive but isolated)
	var laser_uids: Array = b_sev.player.ids.get(CombatSystems.LASER_SMALL, [])
	if not laser_uids.is_empty():
		var luid: int = int(laser_uids[0])
		var lpart: Dictionary = b_sev.player.parts[luid]
		var lc: Vector2i = lpart.cell
		var ls: Vector2i = lpart.size
		for x in range(lc.x - 1, lc.x + ls.x + 1):
			for y in range(lc.y - 1, lc.y + ls.y + 1):
				var nuid := int(b_sev.player.cells.get(Vector2i(x, y), -1))
				if nuid >= 0 and nuid != luid and b_sev.player.parts.has(nuid):
					var np: Dictionary = b_sev.player.parts[nuid]
					if not CombatSystems.is_bridge(np.id):
						np.hp = 0.0
		var sev_list := CombatSystems.refresh_structural_contiguity(b_sev.player)
		_check(luid in sev_list and bool(lpart.get("severed", false)), "StructureContiguityManager severs isolated laser disconnected from bridge")
		b_sev.player.parts[luid].hp = 100.0
		# Refreshing mass excludes severed parts
		var Flight := preload("res://sim/flight_dynamics.gd")
		Flight.refresh_mass(b_sev.player)
		_check(float(b_sev.player.mass) < mass_before, "Flight.refresh_mass excludes severed hull mass")

	# 7. FireSpread: burning room spreads fire to adjacent interior room, blocked by fire_foam
	var d_fire := ShipDesign.new()
	d_fire.starter()
	var b_fire := ShipBattle.new()
	b_fire.start(d_fire)
	var corr_uids: Array = b_fire.player.ids.get("cosmoteer.corridor", [])
	if corr_uids.size() >= 2:
		var src_uid: int = int(corr_uids[0])
		b_fire.player.parts[src_uid].fire = 1.0
		var spread_happened := false
		for _t in 80:
			var rep := CombatSystems.tick_fires(b_fire.player, 0.1)
			b_fire.player.parts[src_uid].fire = 1.0
			if not rep.get("ignited", []).is_empty():
				spread_happened = true
				break
		_check(spread_happened, "FireSpread propagates fire from burning room to adjacent interior cell")

	# 8. BuffManager: real cosmoteer.engine_room adjacent to thruster grants +50% (1.5x) thrust buff
	var mock_ship := {
		"ids": {CombatSystems.ENGINE_ROOM_REAL: [10]},
		"parts": {
			10: {"id": CombatSystems.ENGINE_ROOM_REAL, "hp": 1000.0, "energy": 500, "cell": Vector2i(2, 2), "size": Vector2i(3, 3), "severed": false},
			20: {"id": "cosmoteer.thruster_small", "hp": 500.0, "cell": Vector2i(5, 2), "size": Vector2i(1, 1), "severed": false},
			21: {"id": "cosmoteer.thruster_small", "hp": 500.0, "cell": Vector2i(8, 2), "size": Vector2i(1, 1), "severed": false},
		},
		"cells": {},
	}
	for dx in 3:
		for dy in 3:
			mock_ship.cells[Vector2i(2 + dx, 2 + dy)] = 10
	mock_ship.cells[Vector2i(5, 2)] = 20
	mock_ship.cells[Vector2i(8, 2)] = 21
	_check(is_equal_approx(CombatSystems.thruster_engine_room_buff(mock_ship, mock_ship.parts[20]), 1.5), "adjacent powered engine_room grants +50% (1.5x) thruster buff")
	_check(is_equal_approx(CombatSystems.thruster_engine_room_buff(mock_ship, mock_ship.parts[21]), 1.0), "non-adjacent thruster receives 1.0x unbuffed thrust")

	# 9. BulletEmitter.Recoil: deck cannon imparts Newtonian linear recoil & off-center torque
	var rec_ship := {"position": Vector2.ZERO, "velocity": Vector2.ZERO, "angular_velocity": 0.0, "mass": 60.0, "inertia": 200.0}
	CombatSystems.apply_weapon_recoil(rec_ship, Vector2(0.0, 4.0), Vector2.RIGHT, "cannon_deck", 1.0)
	_check(Vector2(rec_ship.velocity).x < -0.1, "BulletEmitter.Recoil pushes ship opposite fire direction")
	_check(absf(float(rec_ship.angular_velocity)) > 0.05, "Off-center deck cannon recoil applies rotational torque")

	# 10. ArcShield.RecalculateArcRadius: overclock extends active shield arc radius by 1.5x
	var sh_ship := {
		"command": true, "overclock": false,
		"ids": {CombatSystems.SHIELD_SMALL: [1]},
		"parts": {
			1: {"id": CombatSystems.SHIELD_SMALL, "hp": 2000.0, "energy": 3000, "capacity": 6000, "clock": 0, "shield_hp": 5000.0, "shield_max_hp": 6000.0, "shield_active": true, "shield_reboot": 0.0, "shield_flash": 0.0, "shield_radius": 7.5, "stats": {"shield_radius": 7.5, "drain_interval": 1.0, "drain_quantity": 100, "recharge_rate": 600.0, "power_per_hp": 0.5}},
		},
	}
	CombatSystems.tick_shields(sh_ship, 0.05)
	var base_r := float(sh_ship.parts[1].shield_radius)
	sh_ship.overclock = true
	CombatSystems.tick_shields(sh_ship, 0.05)
	_check(absf(float(sh_ship.parts[1].shield_radius) - base_r * 1.5) < 0.01, "Overclock extends ArcShield radius by 1.5x (150%)")

	# 11. ResourceDistributor: capacitor shares power to orthogonally adjacent depleted weapon
	var cap_ship := {
		"ids": {CombatSystems.CAPACITOR: [30]},
		"parts": {
			30: {"id": CombatSystems.CAPACITOR, "hp": 1000.0, "energy": 4000, "capacity": 6000, "cell": Vector2i(2, 2), "size": Vector2i(2, 2), "severed": false},
			31: {"id": CombatSystems.LASER_SMALL, "hp": 1000.0, "energy": 0, "capacity": 2000, "cell": Vector2i(4, 2), "size": Vector2i(2, 1), "severed": false},
		},
		"cells": {},
	}
	for dx in 2:
		for dy in 2:
			cap_ship.cells[Vector2i(2 + dx, 2 + dy)] = 30
	cap_ship.cells[Vector2i(4, 2)] = 31
	cap_ship.cells[Vector2i(5, 2)] = 31
	var moved := CombatSystems.tick_capacitor_distribution(cap_ship, 0.5)
	_check(moved > 0 and int(cap_ship.parts[31].energy) == moved and int(cap_ship.parts[30].energy) == 4000 - moved, "ResourceDistributor transfers power from capacitor to adjacent weapon")

	# 12. Weapon.GetAIFirepowerRating: computes positive ship combat rating
	var fp_full := CombatSystems.ship_firepower_rating(battle.player)
	_check(fp_full > 100.0, "ship_firepower_rating computes positive combat firepower: %.1f" % fp_full)

	# 13. PartSubnetwork`2: connected thermal heat-pipe + radiator + pump subnetwork
	var th_ship := {
		"parts": {
			40: {"id": CombatSystems.HEAT_PIPE, "hp": 500.0, "cell": Vector2i(2, 2), "size": Vector2i(1, 1), "severed": false},
			41: {"id": CombatSystems.RADIATOR, "hp": 800.0, "cell": Vector2i(3, 2), "size": Vector2i(2, 1), "severed": false},
			42: {"id": CombatSystems.THERMAL_AMP_PUMP, "hp": 800.0, "cell": Vector2i(1, 2), "size": Vector2i(1, 1), "severed": false},
		},
		"cells": {Vector2i(2, 2): 40, Vector2i(3, 2): 41, Vector2i(4, 2): 41, Vector2i(1, 2): 42},
	}
	var tnet := CombatSystems.thermal_subnetwork_summary(th_ship)
	_check(int(tnet.subnetworks) == 1 and int(tnet.connected_pipes) == 1 and float(tnet.cooling_mult) > 1.2 and float(tnet.amp_mult) > 1.2, "thermal_subnetwork_summary groups connected pipes, radiators, and amp pumps")

	# 14. AIFleeFromEnemiesModule: disarmed ship triggers evasive flee
	var flee_ship := {"parts": {1: {"id": CombatSystems.BRIDGE_SMALL, "hp": 4000.0, "max_hp": 4000.0, "severed": false}}}
	_check(CombatSystems.should_ai_flee(flee_ship), "AIFleeFromEnemiesModule flees when disarmed")
	_check(not CombatSystems.should_ai_flee(battle.player), "armed healthy ship does not flee")

	# 15. AISelfRepairModule + SpaceCrew: airlock-equipped ship repairs damaged module
	var rep_ship := {
		"command": true,
		"ids": {CombatSystems.AIRLOCK: [50]},
		"crew": [{"alive": true}],
		"parts": {
			50: {"id": CombatSystems.AIRLOCK, "hp": 1000.0, "max_hp": 1000.0, "fire": 0.0, "severed": false},
			51: {"id": "cosmoteer.corridor", "hp": 500.0, "max_hp": 1000.0, "fire": 0.0, "severed": false},
		},
	}
	var healed := CombatSystems.tick_crew_self_repair(rep_ship, 1.0)
	_check(healed > 40.0 and float(rep_ship.parts[51].hp) > 540.0, "Airlock crew self-repair patches damaged hull module")

	# 16. KillCrewEffect: bridge crew protected vs corridor crew exposed
	_check(CombatSystems.is_crew_protected_in_part({"id": CombatSystems.BRIDGE_SMALL}), "KillCrewEffect protects bridge crew")
	_check(not CombatSystems.is_crew_protected_in_part({"id": "cosmoteer.corridor"}), "KillCrewEffect exposes corridor crew")

	# 17. StatusDiffuser & scorched crew slowdown
	var sc_room := {"id": "cosmoteer.corridor", "rotation": 0, "walk_factor": 1.0, "fire": 0.0, "scorched": 6.0}
	_check(absf(CombatSystems.crew_step_speed_factor(sc_room, Vector2i.RIGHT) - 0.5) < 0.02, "scorched status slows crew speed to 0.5x")
	var h_ship := {
		"parts": {
			60: {"id": "cosmoteer.corridor", "hp": 1000.0, "heat": 100.0, "cell": Vector2i(2, 2), "size": Vector2i(1, 1), "severed": false},
			61: {"id": "cosmoteer.corridor", "hp": 1000.0, "heat": 0.0, "cell": Vector2i(3, 2), "size": Vector2i(1, 1), "severed": false},
		},
		"cells": {Vector2i(2, 2): 60, Vector2i(3, 2): 61},
	}
	var h_moved := CombatSystems.diffuse_cell_heat(h_ship, 0.5)
	_check(h_moved > 0.0 and float(h_ship.parts[61].heat) > 0.0 and float(h_ship.parts[60].heat) < 100.0, "StatusDiffuser diffuses heat between adjacent cells")

	# 18. AttackCommand.EstimateFirepowerTowards & SetBestAttackRotation
	var gun_uid: int = int(battle.player.ids[CombatSystems.LASER_SMALL][0])
	var gun_rest: float = float(battle.player.parts[gun_uid].rest_angle)
	var fp_front := CombatSystems.estimate_firepower_towards(battle.player, gun_rest)
	var fp_back := CombatSystems.estimate_firepower_towards(battle.player, gun_rest + PI)
	_check(fp_front > fp_back and fp_back == 0.0, "AttackCommand.EstimateFirepowerTowards scores weapon arc front higher than blind rear")
	_check(absf(wrapf(CombatSystems.best_attack_rotation(battle.player) - gun_rest, -PI, PI)) < 0.05, "AttackCommand.SetBestAttackRotation aligns with primary weapon rest_angle")

	# 19. CareerSimModeManager economy tiers, fame scaling, and surrender tribute
	var rep_hostile := CombatSystems.reputation_economy_factors(-50000)
	var rep_ally := CombatSystems.reputation_economy_factors(3000)
	_check(is_equal_approx(float(rep_hostile.reward_factor), 0.6) and is_equal_approx(float(rep_hostile.buy_factor), 2.0), "Hostile reputation tier applies 60% reward / 200% buy cost")
	_check(is_equal_approx(float(rep_ally.reward_factor), 1.3) and is_equal_approx(float(rep_ally.buy_factor), 0.7), "Allied reputation tier applies 130% reward / 70% buy cost")
	_check(CombatSystems.fame_reward_multiplier(200) > CombatSystems.fame_reward_multiplier(0), "Fame level multiplier scales upward with fame")
	var bribe_weak := CombatSystems.surrender_bribe_cost(1000.0, 500.0, 20000.0)
	var bribe_strong := CombatSystems.surrender_bribe_cost(500.0, 2000.0, 80000.0)
	_check(bribe_strong > bribe_weak and bribe_weak >= 1000, "CareerSimModeManager.GetSurrenderForPrice scales with enemy firepower & ship cost")

	# 20. CommandProvider/CommandConsumer: Command Points budget & overload detection
	var cp_starter := CombatSystems.command_points_summary(design.parts)
	_check(int(cp_starter.provided) == 50 and int(cp_starter.consumed) > 0 and not bool(cp_starter.overloaded), "Starter ship has 50 Command Points and is not overloaded")
	var cp_over := CombatSystems.command_points_summary([
		{"id": CombatSystems.BRIDGE_SMALL},
		{"id": CombatSystems.CANNON_DECK}, {"id": CombatSystems.CANNON_DECK},
		{"id": CombatSystems.CANNON_DECK}, {"id": CombatSystems.CANNON_DECK},
		{"id": CombatSystems.CANNON_DECK},
	])
	_check(bool(cp_over.overloaded) and float(cp_over.efficiency) < 1.0, "Exceeding 50 Command Points flags command overload and degrades efficiency")
	var cp_cap := CombatSystems.command_points_summary([{"id": CombatSystems.BRIDGE_LARGE}])
	_check(int(cp_cap.provided) == 1000, "Large control room provides 1000 Command Points")

	# 21. BulletAcceleration: missile launch speed factor & acceleration
	_check(is_equal_approx(CombatSystems.missile_acceleration("missile"), 65.0), "HE missile acceleration == 65.0")
	_check(is_equal_approx(CombatSystems.missile_acceleration("missile_emp"), 75.0), "EMP missile acceleration == 75.0")
	_check(CombatSystems.missile_launch_speed_factor() > 0.2 and CombatSystems.missile_launch_speed_factor() < 0.8, "Missile launches below cruise speed and accelerates")

	# 22. Live AttackCommand heading_offset in Flight.ai_orders
	var Flight2 := preload("res://sim/flight_dynamics.gd")
	var ord_bow := Flight2.ai_orders(battle.player, battle.enemy, 0.0, "attack", 0.0)
	var ord_broad := Flight2.ai_orders(battle.player, battle.enemy, 0.0, "attack", PI * 0.5)
	_check(absf(ord_bow.z - ord_broad.z) > 0.1, "Flight.ai_orders steers toward AttackCommand heading_offset")

	# 23. BaseExplosiveEffectRules: angular-slice blast shielding (armor protects interior reactor behind it)
	var blast_ship := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"parts": {
			101: {"id": "cosmoteer.armor", "hp": 4000.0, "max_hp": 4000.0, "cell": Vector2i(2, 0), "size": Vector2i(1, 1)},
			102: {"id": CombatSystems.REACTOR_SMALL, "hp": 4000.0, "max_hp": 4000.0, "cell": Vector2i(4, 0), "size": Vector2i(1, 1)},
			103: {"id": CombatSystems.REACTOR_SMALL, "hp": 4000.0, "max_hp": 4000.0, "cell": Vector2i(-4, 0), "size": Vector2i(1, 1)},
		},
	}
	CombatSystems.apply_aoe_splash(blast_ship, Vector2.ZERO, 10.0, 2000.0, -1)
	var shielded_hp := float(blast_ship.parts[102].hp)
	var exposed_hp := float(blast_ship.parts[103].hp)
	_check(shielded_hp > exposed_hp + 200.0, "BaseExplosiveEffectRules angular slice armor shielding protects rear reactor (%.0f > %.0f)" % [shielded_hp, exposed_hp])

	# 24. ExplosiveResourceDrainEffectRules: EMP blast drains nearby rooms & active shield + applies disruptor_drain
	var emp_ship := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"parts": {
			201: {"id": CombatSystems.LASER_SMALL, "hp": 1000.0, "energy": 3000, "cell": Vector2i(1, 0), "size": Vector2i(1, 1)},
			202: {"id": CombatSystems.SHIELD_SMALL, "hp": 2000.0, "energy": 3000, "shield_active": true, "shield_hp": 900.0, "shield_flash": 0.0, "shield_reboot": 0.0, "stats": {"reboot_delay": 2.5}, "cell": Vector2i(2, 0), "size": Vector2i(1, 1)},
		},
	}
	var emp_res := CombatSystems.apply_emp_drain(emp_ship, Vector2.ZERO, 12.0, 18000.0)
	_check(int(emp_res.parts_drained) == 2 and int(emp_res.energy_drained) > 1000, "ExplosiveResourceDrainEffectRules drains multiple nearby powered modules")
	_check(float(emp_ship.parts[201].get("disruptor_drain", 0.0)) >= 3.9, "EMP blast applies disruptor_drain status to affected rooms")
	_check(202 in emp_res.shields_collapsed and not bool(emp_ship.parts[202].shield_active), "EMP blast collapses weakened active shield within radius")

	# 25. AreaImpulseEffectRules & Tractor Newton's 3rd Law
	var imp_ship := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"velocity": Vector2.ZERO, "angular_velocity": 0.0, "mass": 50.0, "inertia": 150.0,
		"parts": {
			1: {"id": "cosmoteer.armor", "hp": 1000.0, "cell": Vector2i(0, 4), "size": Vector2i(1, 1)},
		},
	}
	CombatSystems.apply_area_impulse(imp_ship, Vector2(-3.0, 4.5), 10.0, 360.0)
	_check(Vector2(imp_ship.velocity).x > 0.05 and absf(float(imp_ship.angular_velocity)) > 0.05, "AreaImpulseEffectRules imparts radial linear knockback and off-center torque")
	var tb_ship := {
		"command": true, "position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0, "velocity": Vector2.ZERO, "mass": 50.0,
		"ids": {CombatSystems.TRACTOR_BEAM: [301]},
		"parts": {301: {"id": CombatSystems.TRACTOR_BEAM, "hp": 1000.0, "energy": 1000, "cell": Vector2i.ZERO, "size": Vector2i(1, 1), "stats": {"tractor_range": 300.0, "tractor_force": 4500.0}}},
	}
	var tb_target := {"position": Vector2(60.0, 0.0), "velocity": Vector2.ZERO, "mass": 100.0}
	CombatSystems.tick_tractor_beams(tb_ship, tb_target, "player", 0.1)
	_check(Vector2(tb_target.velocity).x < -0.5 and Vector2(tb_ship.velocity).x > 0.5, "Tractor beam pulls target and imparts Newton's 3rd-law reaction pull on emitter ship")

	# 26. FtlManager: hyperdrive coverage efficiency & local jump fuel cost
	var ftl_none := {"mass": 80.0, "ids": {}, "parts": {1: {"id": CombatSystems.BRIDGE_SMALL, "hp": 4000.0, "cell": Vector2i(0, 0), "size": Vector2i(2, 2), "severed": false}}}
	var ftl_large := {
		"mass": 80.0,
		"ids": {CombatSystems.HYPERDRIVE_LARGE: [2]},
		"parts": {
			1: {"id": CombatSystems.BRIDGE_SMALL, "hp": 4000.0, "cell": Vector2i(0, 0), "size": Vector2i(2, 2), "severed": false},
			2: {"id": CombatSystems.HYPERDRIVE_LARGE, "hp": 2000.0, "cell": Vector2i(2, 0), "size": Vector2i(4, 4), "severed": false},
		},
	}
	var eff_none := CombatSystems.ftl_jump_efficiency(ftl_none)
	var eff_large := CombatSystems.ftl_jump_efficiency(ftl_large)
	_check(float(eff_none.efficiency) == 0.0 and is_equal_approx(float(eff_large.efficiency), 0.5), "FtlManager computes exact 50% jump efficiency inside hyperdrive_large range")
	_check(CombatSystems.ftl_local_jump_fuel_cost(ftl_large, 500.0) < CombatSystems.ftl_local_jump_fuel_cost(ftl_none, 500.0), "Hyperdrive coverage lowers FTL local jump fuel cost")

	# 27. ShipNebulasTracker: Electron Nebula halves linear & angular drag in Flight.advance
	var neb_elec := CombatSystems.nebula_environment({"nebula": "electron"})
	_check(is_equal_approx(float(neb_elec.linear_damping_factor), 0.5) and is_equal_approx(float(neb_elec.angular_damping_factor), 0.5), "Electron nebula exposes 50% linear & angular damping factors")
	var b_norm := ShipBattle.new()
	b_norm.start(design)
	var b_elec := ShipBattle.new()
	b_elec.start(design, null, {"nebula": "electron"})
	b_norm.player.velocity = Vector2(30.0, 0.0)
	b_elec.player.velocity = Vector2(30.0, 0.0)
	Flight2.advance(b_norm.player, Vector2.ZERO, 0.0, 0.5)
	Flight2.advance(b_elec.player, Vector2.ZERO, 0.0, 0.5)
	_check(Vector2(b_elec.player.velocity).x > Vector2(b_norm.player.velocity).x + 0.2, "ShipNebulasTracker electron nebula reduces velocity damping during Flight.advance")

	# 28. ChainLightningEffectRules: Ion Storm lightning hits active shield first or chains across hull parts
	var storm_ship := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"ids": {},
		"parts": {
			401: {"id": "cosmoteer.corridor", "hp": 1000.0, "cell": Vector2i(0, 0), "size": Vector2i(1, 1)},
			402: {"id": "cosmoteer.corridor", "hp": 1000.0, "cell": Vector2i(2, 0), "size": Vector2i(1, 1)},
			403: {"id": "cosmoteer.corridor", "hp": 1000.0, "cell": Vector2i(4, 0), "size": Vector2i(1, 1)},
		},
	}
	var strike_hull := CombatSystems.tick_ion_storm_lightning(storm_ship, "player", 0.016, 42, true)
	_check(bool(strike_hull.struck) and strike_hull.arcs.size() >= 2, "ChainLightningEffectRules arcs across multiple adjacent hull parts (%d arcs)" % strike_hull.arcs.size())
	var dmg_count := 0
	for p_storm in storm_ship.parts.values():
		if float(p_storm.hp) < 1000.0:
			dmg_count += 1
	_check(dmg_count >= 2, "ChainLightningEffectRules damages primary & chained modules (%d damaged)" % dmg_count)

	# 29. AreaShieldStatusApplicationEffectRules: disrupted shield bleeds HP over tick_shields
	var sd_ship := {
		"command": true, "overclock": false, "position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"ids": {CombatSystems.SHIELD_SMALL: [501]},
		"parts": {
			501: {"id": CombatSystems.SHIELD_SMALL, "hp": 2000.0, "energy": 0, "capacity": 6000, "clock": 0, "cell": Vector2i.ZERO, "size": Vector2i(1, 1), "shield_hp": 3000.0, "shield_max_hp": 6000.0, "shield_active": true, "shield_reboot": 0.0, "shield_flash": 0.0, "shield_radius": 7.5, "stats": {"shield_radius": 7.5, "drain_interval": 1.0, "drain_quantity": 100, "recharge_rate": 600.0, "power_per_hp": 0.5}},
		},
	}
	var aff_sh := CombatSystems.apply_shield_area_status(sd_ship, Vector2.ZERO, 10.0, 3.0)
	sd_ship.parts[501].energy = 1
	CombatSystems.tick_shields(sd_ship, 0.5)
	_check(aff_sh == 1 and float(sd_ship.parts[501].shield_hp) < 2990.0, "AreaShieldStatusApplicationEffectRules disrupts shield and bleeds shield HP")

	# 30. SalvageJob.CanAssistWithManipulator: manipulator beams scale combat salvage multiplier
	var sal_plain := {"ids": {}, "parts": {}}
	var sal_manip := {
		"ids": {CombatSystems.MANIPULATOR_BEAM: [601, 602]},
		"parts": {
			601: {"id": CombatSystems.MANIPULATOR_BEAM, "hp": 1000.0, "severed": false},
			602: {"id": CombatSystems.MANIPULATOR_BEAM, "hp": 1000.0, "severed": false},
		},
	}
	_check(is_equal_approx(CombatSystems.salvage_multiplier(sal_plain), 1.0), "Ship without manipulator beams has 1.0x salvage yield")
	_check(is_equal_approx(CombatSystems.salvage_multiplier(sal_manip), 1.7), "2 live manipulator beams grant 1.7x salvage yield multiplier")

	# 31. Wave 9 - SpawnBulletsEffectRules & BulletProximityAcceleration: mine repulsion, shield bypass & 16-shrapnel burst
	var mines_pair: Array[Dictionary] = [
		{"is_mine": true, "pos": Vector2(0.0, 0.0), "velocity": Vector2.ZERO, "speed": 10.0},
		{"is_mine": true, "pos": Vector2(4.0, 0.0), "velocity": Vector2.ZERO, "speed": 10.0},
	]
	CombatSystems.apply_mine_repulsion(mines_pair, 0.5)
	_check(Vector2(mines_pair[0].velocity).x < -0.5 and Vector2(mines_pair[1].velocity).x > 0.5, "BulletProximityAcceleration repels nearby mines apart")
	var shrap := CombatSystems.spawn_mine_shrapnel({"pos": Vector2(10.0, 20.0), "velocity": Vector2.ZERO, "side": "player", "source_uid": 1, "target_uid": 2, "power": 1.0})
	_check(shrap.size() == 16 and str(shrap[0].kind) == "mine_shrapnel" and is_equal_approx(float(shrap[0].penetration), 2.0), "SpawnBulletsEffectRules spawns 16 penetrating shrapnel bolts")
	var bypass_hit := CombatSystems.intercept_shield(sd_ship, Vector2(20.0, 0.0), Vector2.ZERO, true)
	_check(bypass_hit.is_empty(), "Mines with bypass_shields=true pass straight through active ArcShields")

	# 32. Wave 9 - ArcShield.GetBlockedArc / CheckBlocked: Large Shield perimeter blocked by protruding operational part, Small Shield unblocked
	var obs_ship := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"ids": {CombatSystems.SHIELD_LARGE: [701], CombatSystems.SHIELD_SMALL: [702]},
		"parts": {
			701: {"uid": 701, "id": CombatSystems.SHIELD_LARGE, "hp": 4000.0, "cell": Vector2i(0, 0), "size": Vector2i(3, 3), "rotation": 1, "shield_active": true, "shield_hp": 18000.0, "shield_radius": 13.0, "shield_arc_rad": deg_to_rad(160.0), "health_type": "Operational"},
			702: {"uid": 702, "id": CombatSystems.SHIELD_SMALL, "hp": 2000.0, "cell": Vector2i(0, 10), "size": Vector2i(2, 2), "rotation": 1, "shield_active": true, "shield_hp": 6000.0, "shield_radius": 7.5, "shield_arc_rad": deg_to_rad(90.0), "health_type": "Operational"},
			# Operational module sitting right on Large Shield's forward perimeter (x ~ 14.5) and Small Shield's perimeter (x ~ 8.5, y ~ 11)
			703: {"uid": 703, "id": CombatSystems.REACTOR_SMALL, "hp": 2000.0, "cell": Vector2i(14, 1), "size": Vector2i(2, 2), "health_type": "Operational"},
			704: {"uid": 704, "id": CombatSystems.REACTOR_SMALL, "hp": 2000.0, "cell": Vector2i(8, 10), "size": Vector2i(2, 2), "health_type": "Operational"},
		},
	}
	var lg_center := CombatSystems.shield_world_center(obs_ship, obs_ship.parts[701])
	var sm_center := CombatSystems.shield_world_center(obs_ship, obs_ship.parts[702])
	var lg_blocked := CombatSystems.intercept_shield(obs_ship, lg_center + Vector2(20.0, 0.0), lg_center)
	var sm_unblocked := CombatSystems.intercept_shield(obs_ship, sm_center + Vector2(20.0, 0.0), sm_center)
	_check(lg_blocked.is_empty(), "ArcShield.GetBlockedArc blocks Large Shield ray where operational part crosses perimeter")
	_check(not sm_unblocked.is_empty() and int(sm_unblocked.uid) == 702, "Small Shield projects cleanly across friendly operational parts")

	# 33. Wave 9 - Thermal Missile GridStatusApplication: floods heat across Chebyshev <= 3 tiles & 10% shield bleed
	var th_target := {
		"parts": {
			801: {"id": CombatSystems.REACTOR_SMALL, "hp": 2000.0, "cell": Vector2i(2, 2), "size": Vector2i(2, 2), "heat": 0.0, "fire": 0.0, "health_type": "Operational"},
			802: {"id": CombatSystems.LASER_SMALL, "hp": 1000.0, "cell": Vector2i(4, 2), "size": Vector2i(1, 2), "heat": 0.0, "fire": 0.0, "health_type": "Operational"},
			803: {"id": "cosmoteer.corridor", "hp": 1000.0, "cell": Vector2i(12, 12), "size": Vector2i(1, 1), "heat": 0.0, "fire": 0.0, "health_type": "Operational"},
			804: {"id": CombatSystems.SHIELD_SMALL, "hp": 2000.0, "cell": Vector2i(0, 2), "size": Vector2i(2, 2), "heat": 0.0, "fire": 0.0, "health_type": "Operational"},
		},
	}
	var th_sh := CombatSystems.apply_thermal_missile_heat(th_target, 804, true)
	_check(float(th_target.parts[804].heat) > 10.0 and float(th_target.parts[804].heat) < 25.0, "Thermal missile shield hit transfers 10% heat pool to shield generator")
	var th_hull := CombatSystems.apply_thermal_missile_heat(th_target, 801, false)
	_check(int(th_hull.heated_parts) >= 2 and float(th_target.parts[801].heat) > 40.0 and float(th_target.parts[802].heat) > 20.0 and float(th_target.parts[803].heat) == 0.0, "Thermal missile GridStatusApplication floods heat within 3-tile neighborhood only")

	# 34. Wave 9 - Flak Dual-Filter Multi-Munition Airburst (4.0m radius shreds entire incoming missile cluster)
	var flak_ship := {
		"command": true, "position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"ids": {CombatSystems.FLAK_CANNON: [901]},
		"parts": {
			901: {"uid": 901, "id": CombatSystems.FLAK_CANNON, "hp": 3000.0, "staffed": 2, "energy": 500, "flak_cooldown": 0.0, "flak_intercepts": 0, "cell": Vector2i.ZERO, "size": Vector2i(2, 2), "rotation": 1, "stats": {"crew_required": 2, "flak_defense_range": 90.0, "flak_defense_arc_deg": 120.0, "flak_defense_interval": 0.45}},
		},
	}
	var salvo: Array[Dictionary] = [
		{"side": "enemy", "kind": "missile", "pos": Vector2(45.0, 0.0), "hp": 250.0},
		{"side": "enemy", "kind": "missile", "pos": Vector2(46.5, 1.2), "hp": 250.0},
		{"side": "enemy", "kind": "mine", "pos": Vector2(44.0, -1.5), "hp": 400.0},
		{"side": "enemy", "kind": "missile", "pos": Vector2(45.0, 18.0), "hp": 250.0},
	]
	var flak_kills := CombatSystems.tick_flak_defense(flak_ship, "player", salvo, 0.016)
	_check(flak_kills.size() == 3 and int(flak_ship.parts[901].flak_intercepts) == 3, "Flak 4m airburst shreds all 3 clustered munitions while sparing distant missile (got %d)" % flak_kills.size())

	# 35. Wave 10 - Meltdown Thermal Overclock: Large Cannon 20-pellet 80-deg shrapnel cone, Deck Cannon 9-tile crew stun, PD 150m rapid intercept, Tractor 2x force & Reactor 3x output
	_check(int(mech.get("version", 0)) >= 10 and int(mech.get("traced_methods", 0)) >= 168, "dll_mechanics.json v10 traces >= 168 Cosmoteer.dll methods")
	var lc_shrap := CombatSystems.spawn_large_cannon_overclock_shrapnel({"pos": Vector2(5.0, 0.0), "velocity": Vector2(220.0, 0.0), "damage": 2600.0, "power": 1.0, "side": "player", "source_uid": 10, "target_uid": 20})
	_check(lc_shrap.size() == 20 and str(lc_shrap[0].kind) == "cannon_shrapnel" and is_equal_approx(float(lc_shrap[0].penetration), 20.0), "Large Cannon Overclock spawns 20 armor-piercing (pen=20) shrapnel in 80-deg cone")
	var stun_ship := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"crew": [
			{"alive": true, "pos": Vector2(2.0, 2.0), "stun": 0.0},
			{"alive": true, "pos": Vector2(20.0, 20.0), "stun": 0.0},
		],
	}
	var stunned_n := CombatSystems.apply_deck_cannon_crew_stun(stun_ship, Vector2(2.5, 2.5), 9.0, 1.5)
	_check(stunned_n == 1 and is_equal_approx(float(stun_ship.crew[0].stun), 1.5) and float(stun_ship.crew[1].stun) == 0.0, "AreaCrewStunEffectRules.StunCrewInside stuns crew within 9-tile radius for 1.5s")
	var pd_oc_ship := {
		"command": true, "overclock": true, "position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"ids": {CombatSystems.POINT_DEFENSE: [951]},
		"parts": {
			951: {"uid": 951, "id": CombatSystems.POINT_DEFENSE, "hp": 1000.0, "energy": 500, "pd_cooldown": 0.0, "pd_intercepts": 0, "cell": Vector2i.ZERO, "size": Vector2i(1, 1), "rotation": 1, "stats": {"pd_range": 68.0, "pd_fire_interval": 0.18, "pd_damage": 140.0, "pd_energy_per_shot": 40, "firing_arc_deg": 220.0}},
		},
	}
	var far_missile: Array[Dictionary] = [{"side": "enemy", "homing": true, "pos": Vector2(125.0, 0.0), "hp": 120.0}]
	var pd_oc_shots := CombatSystems.tick_point_defense(pd_oc_ship, "player", far_missile, 0.016)
	_check(pd_oc_shots.size() == 1 and float(pd_oc_ship.parts[951].pd_cooldown) < 0.10, "Overclocked Point Defense intercepts missile at 125m (150m range) with 11.25/s rapid cooldown")
	_check(is_equal_approx(CombatSystems.reactor_overclock_mult(CombatSystems.REACTOR_SMALL, true), 3.0) and is_equal_approx(CombatSystems.reactor_overclock_mult(CombatSystems.REACTOR_MED, true), 2.5) and is_equal_approx(CombatSystems.reactor_overclock_mult(CombatSystems.REACTOR_LARGE, true), 1.5), "Reactor Overclock multipliers match 300% / 250% / 150% Cosmoteer rules")

	# 36. Wave 11 - Resonance Lance directional heat penetration & shield overload, Armor EMP drain absorption & wedge resistance, Contiguous Chaingun Magazine Chain & Controlled Explosive Charge detonation
	_check(int(mech.get("version", 0)) >= 11 and int(mech.get("traced_methods", 0)) >= 186, "dll_mechanics.json v11 traces >= 186 Cosmoteer.dll methods")
	_check(is_equal_approx(CombatSystems.part_penetration_resistance(CombatSystems.ARMOR_1X2_WEDGE), 5.0) and is_equal_approx(CombatSystems.part_penetration_resistance("cosmoteer.armor"), 7.0), "Armor wedges use InitialPenetrationResistance=5 while full armor uses 7")
	var emp_shielded_ship := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0, "ids": {},
		"parts": {
			1001: {"id": "cosmoteer.armor", "hp": 2000.0, "energy": 0, "cell": Vector2i(0, 0), "size": Vector2i(1, 1)},
			1002: {"id": "cosmoteer.armor_wedge", "hp": 2000.0, "energy": 0, "cell": Vector2i(1, 0), "size": Vector2i(1, 1)},
			1003: {"id": CombatSystems.CAPACITOR, "hp": 2000.0, "energy": 2000, "cell": Vector2i(3, 0), "size": Vector2i(2, 2)},
		},
	}
	var emp_abs_rep := CombatSystems.apply_emp_drain(emp_shielded_ship, Vector2(-1.0, 0.0), 12.0, 1200.0)
	_check(is_equal_approx(float(emp_abs_rep.get("armor_absorbed", 0.0)), 1000.0) and int(emp_shielded_ship.parts[1003].energy) == 1800, "Outer armor & wedge absorb 500 EMP drain each before interior capacitor is drained")
	var chain_ship := {
		"ids": {CombatSystems.CHAINGUN: [1101]},
		"cells": {Vector2i(0, 0): 1101, Vector2i(0, 1): 1102, Vector2i(0, 2): 1103, Vector2i(0, 3): 1104},
		"parts": {
			1101: {"id": CombatSystems.CHAINGUN, "hp": 3000.0, "cell": Vector2i(0, 0), "size": Vector2i(1, 1), "stats": {"battery_capacity": 6000}},
			1102: {"id": CombatSystems.CHAINGUN_MAG, "hp": 2000.0, "cell": Vector2i(0, 1), "size": Vector2i(1, 1), "severed": false},
			1103: {"id": CombatSystems.CHAINGUN_MAG, "hp": 2000.0, "cell": Vector2i(0, 2), "size": Vector2i(1, 1), "severed": false},
			1104: {"id": CombatSystems.CHAINGUN_MAG, "hp": 2000.0, "cell": Vector2i(0, 3), "size": Vector2i(1, 1), "severed": false},
		},
	}
	CombatSystems.refresh_chainguns(chain_ship)
	_check(int(chain_ship.parts[1101].chaingun_mag_count) == 3 and int(chain_ship.parts[1101].capacity) == 18000, "ChaingunMagConnection traverses all 3 contiguous chained magazines (capacity=%d)" % int(chain_ship.parts[1101].capacity))
	var res_attacker := {
		"ids": {CombatSystems.THERMAL_AMP_PUMP: [1, 2, 3], CombatSystems.THERMAL_DIL_PUMP: [4, 5]},
		"parts": {
			1: {"hp": 2000.0}, 2: {"hp": 2000.0}, 3: {"hp": 2000.0},
			4: {"hp": 2000.0}, 5: {"hp": 2000.0},
		},
	}
	var res_victim := {
		"heading": 0.0,
		"parts": {
			1201: {"id": "cosmoteer.armor", "hp": 4000.0, "cell": Vector2i(0, 0), "size": Vector2i(1, 1), "heat": 0.0, "health_type": "Operational"},
			1202: {"id": CombatSystems.REACTOR_SMALL, "hp": 2000.0, "cell": Vector2i(5, 0), "size": Vector2i(1, 1), "heat": 0.0, "health_type": "Operational"},
			1203: {"id": "cosmoteer.corridor", "hp": 1000.0, "cell": Vector2i(0, 5), "size": Vector2i(1, 1), "heat": 0.0, "health_type": "Operational"},
			1204: {"id": CombatSystems.SHIELD_SMALL, "hp": 2000.0, "cell": Vector2i(0, 2), "size": Vector2i(2, 2), "heat": 0.0, "shield_disrupted": 0.0, "health_type": "Operational"},
		},
	}
	var res_hull := CombatSystems.apply_resonance_beam_thermal(res_attacker, res_victim, 1201, Vector2.RIGHT, false, 0.5)
	_check(float(res_victim.parts[1202].heat) > 10.0 and float(res_victim.parts[1203].heat) == 0.0 and int(res_hull.heated_parts) >= 2, "Resonance Lance HitDirectionCostFactor=0.5 penetrates 5 tiles forward along beam while sparing 5 tiles sideways")
	var res_sh := CombatSystems.apply_resonance_beam_thermal(res_attacker, res_victim, 1204, Vector2.RIGHT, true, 0.5)
	_check(float(res_sh.shield_overload) > 1.9 and float(res_victim.parts[1204].shield_disrupted) > 1.9, "Resonance Lance Dilation Pumps amplify shield overload duration (>1.9s)")
	var d_charge := ShipDesign.new()
	d_charge.mine_factory_carrier()
	var b_charge := ShipBattle.new()
	_check(b_charge.start(d_charge) and b_charge.detonate_explosive_charges("player") >= 1, "MPSelfDestructPartsInput controlled Explosive Charge detonation fires cleanly in ShipBattle")

	# 37. Wave 12 - Tractor 3-mode (Pull/Push/Tether) + 600m StretchRange, Heat Exchanger 5-tile equalizer, Tactical FTL Beacon zero-scatter jump & Hull Ramming impact
	_check(int(mech.get("version", 0)) >= 12 and int(mech.get("traced_methods", 0)) >= 205, "dll_mechanics.json v12 traces >= 205 Cosmoteer.dll methods")
	var trac_ship := {
		"command": true, "overclock": false, "position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"mass": 80.0, "velocity": Vector2.ZERO,
		"ids": {CombatSystems.TRACTOR_BEAM: [1301]},
		"parts": {
			1301: {"uid": 1301, "id": CombatSystems.TRACTOR_BEAM, "hp": 3000.0, "energy": 4000, "cell": Vector2i.ZERO, "size": Vector2i(2, 2), "stats": {"tractor_range": 300.0, "tractor_force": 4500.0}},
		},
	}
	var trac_enemy := {"position": Vector2(250.0, 0.0), "velocity": Vector2.ZERO, "mass": 50.0}
	var tb_pull := CombatSystems.tick_tractor_beams(trac_ship, trac_enemy, "player", 0.5, "pull")
	_check(tb_pull.size() == 1 and Vector2(trac_enemy.velocity).x < -10.0, "Tractor Beam Pull mode accelerates target inward")
	trac_enemy.position = Vector2(480.0, 0.0) # Beyond 300m acquire_range, inside 600m StretchRange while locked!
	trac_enemy.velocity = Vector2.ZERO
	var tb_push := CombatSystems.tick_tractor_beams(trac_ship, trac_enemy, "player", 0.5, "push")
	_check(tb_push.size() == 1 and Vector2(trac_enemy.velocity).x > 10.0, "Locked Tractor Beam maintains beam up to 600m StretchRange and Push mode repels target")
	var exch_ship := {
		"ids": {CombatSystems.HEAT_EXCHANGER: [1401]},
		"parts": {
			1401: {"id": CombatSystems.HEAT_EXCHANGER, "hp": 1000.0, "cell": Vector2i(2, 2), "size": Vector2i(1, 1), "severed": false},
			1402: {"id": CombatSystems.LASER_LARGE, "hp": 2000.0, "cell": Vector2i(5, 2), "size": Vector2i(2, 2), "heat": 60.0, "nozzles": [], "severed": false},
			1403: {"id": CombatSystems.THERMAL_BATTERY, "hp": 4000.0, "cell": Vector2i(0, 2), "size": Vector2i(2, 2), "heat": 0.0, "nozzles": [], "severed": false},
		},
	}
	var ex_abs := CombatSystems.tick_heat_exchangers(exch_ship, 1.0)
	_check(ex_abs > 20.0 and float(exch_ship.parts[1402].heat) < 40.0 and float(exch_ship.parts[1403].heat) > 4.0, "Heat Exchanger absorbs excess heat within 5-tile edge distance and transfers into Thermal Battery")
	var ram_a := {"parts": {1501: {"id": "cosmoteer.armor_wedge", "hp": 2000.0}}}
	var ram_b := {"parts": {1502: {"id": CombatSystems.LASER_SMALL, "hp": 2000.0}}}
	var ram_rep := CombatSystems.apply_ramming_impact(ram_a, ram_b, {"a_uid": 1501, "b_uid": 1502, "closing_speed": 22.0, "impulse": 400.0, "pos": Vector2.ZERO})
	_check(bool(ram_rep.applied) and float(ram_rep.dmg_to_b) > float(ram_rep.dmg_to_a) * 3.0, "Armor Wedge ramming cushions self-damage (0.35x) while dealing 1.35x crush damage to unarmored enemy module")
	var ftl_ship := {
		"command": true, "position": Vector2(-120.0, 0.0), "previous_position": Vector2(-120.0, 0.0),
		"heading": 0.0, "previous_heading": 0.0, "velocity": Vector2.ZERO, "angular_velocity": 0.0, "mass": 60.0,
		"ids": {CombatSystems.HYPERDRIVE_SMALL: [1601], CombatSystems.HYPERDRIVE_BEACON: [1602]},
		"parts": {
			1601: {"id": CombatSystems.HYPERDRIVE_SMALL, "hp": 2000.0, "energy": 3000, "cell": Vector2i(0, 0), "size": Vector2i(2, 2), "severed": false},
			1602: {"id": CombatSystems.HYPERDRIVE_BEACON, "hp": 2000.0, "energy": 2000, "cell": Vector2i(2, 0), "size": Vector2i(2, 2), "severed": false},
		},
	}
	var ftl_target := {"position": Vector2(100.0, 0.0), "heading": PI, "ids": {}, "parts": {}}
	var ftl_rep := CombatSystems.execute_tactical_ftl_jump(ftl_ship, ftl_target)
	_check(bool(ftl_rep.jumped) and bool(ftl_rep.beacon_locked) and Vector2(ftl_ship.position).distance_to(Vector2(215.0, 0.0)) < 0.5, "Tactical FTL Jump with Hyperdrive Beacon blinks directly to zero-scatter rear flank")

	# 38. Wave 13 - Solar Corona sunward shield shadowing vs unshielded exterior heating, Weapon Fire Sync Modes (hold/alternating/salvo) & Enemy Diplomatic Surrender offer
	_check(int(mech.get("version", 0)) >= 13 and int(mech.get("traced_methods", 0)) >= 224, "dll_mechanics.json v13 traces >= 224 Cosmoteer.dll methods")
	var sun_shielded := {
		"position": Vector2.ZERO, "center_of_mass": Vector2.ZERO, "heading": 0.0,
		"ids": {CombatSystems.SHIELD_SMALL: [1701]},
		"parts": {
			1701: {"uid": 1701, "id": CombatSystems.SHIELD_SMALL, "hp": 2000.0, "cell": Vector2i(0, 0), "size": Vector2i(2, 2), "rest_angle": -PI * 0.5, "shield_active": true, "shield_hp": 5000.0, "shield_max_hp": 6000.0, "shield_arc_rad": deg_to_rad(120.0), "stats": {}},
			1702: {"uid": 1702, "id": CombatSystems.REACTOR_SMALL, "hp": 2000.0, "cell": Vector2i(0, 2), "size": Vector2i(2, 2), "heat": 0.0, "severed": false},
		},
	}
	var sc_sh := CombatSystems.tick_solar_corona_hazard(sun_shielded, Vector2(0.0, 1.0), 1.0)
	_check(bool(sc_sh.shielded) and float(sun_shielded.parts[1702].heat) == 0.0 and float(sun_shielded.parts[1701].shield_hp) < 5000.0, "Sunward ArcShield blocks Solar Corona radiation from heating interior hull")
	sun_shielded.parts[1701].shield_active = false
	var sc_unsh := CombatSystems.tick_solar_corona_hazard(sun_shielded, Vector2(0.0, 1.0), 1.0)
	_check(not bool(sc_unsh.shielded) and int(sc_unsh.exposed_parts) >= 1 and float(sun_shielded.parts[1701].heat) > 10.0, "Unshielded exterior sunward parts absorb Solar Corona heat & damage")
	var sur_player := {
		"parts": {
			1: {"id": CombatSystems.CANNON_DECK, "hp": 8000.0, "max_hp": 8000.0, "severed": false, "stats": {"damage": 4200.0, "fire_interval": 2.2}},
			2: {"id": CombatSystems.SHIELD_LARGE, "hp": 4000.0, "max_hp": 4000.0, "severed": false, "shield_max_hp": 18000.0, "stats": {}},
		},
	}
	var sur_enemy := {
		"parts": {
			11: {"id": CombatSystems.BRIDGE_SMALL, "hp": 800.0, "max_hp": 2000.0, "severed": false, "stats": {}},
			12: {"id": "cosmoteer.armor", "hp": 0.0, "max_hp": 4000.0, "severed": false, "stats": {}},
		},
	}
	var sur_eval := CombatSystems.evaluate_enemy_surrender(sur_player, sur_enemy, 8.0)
	_check(bool(sur_eval.surrenders) and int(sur_eval.tribute) >= 500, "AIDialogueModule crippled disarmed enemy offers credit surrender tribute (%d CR)" % int(sur_eval.tribute))
	var d_sync := ShipDesign.new()
	d_sync.flight_starter()
	var b_sync := ShipBattle.new()
	_check(b_sync.start(d_sync) and b_sync.set_fire_mode("hold"), "ShipBattle supports weapon fire sync modes (hold/alternating/salvo/autofire)")
	b_sync.step(3.0)
	_check(int(b_sync.player.shots) == 0, "Hold Fire mode prevents player weapons from expending shots")
	b_sync.enemy_surrender_offer = 1250
	_check(b_sync.accept_enemy_surrender() and b_sync.result == "win" and b_sync.outcome_reason == "enemy_surrender" and b_sync.salvage_credits >= 1250, "Accepting enemy surrender awards tribute credits and resolves victory")

	print("DLL mechanics checks: %d; failures: %d" % [checks, failed])
	quit(1 if failed else 0)
