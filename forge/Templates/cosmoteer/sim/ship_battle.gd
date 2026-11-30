extends RefCounted

const ShipDesign := preload("res://sim/ship_design.gd")
const Flight := preload("res://sim/flight_dynamics.gd")
const Special := preload("res://sim/special_propulsion.gd")
const EngineRoom := preload("res://sim/engine_room.gd")
const CombatSystems := preload("res://sim/combat_systems.gd")
const WeaponRigs := preload("res://sim/weapon_rigs.gd")
const REACTOR := "cosmoteer.reactor_small"
const GUN := "cosmoteer.laser_blaster_small"
const BRIDGE := "cosmoteer.control_room_small"
const BUNK := "cosmoteer.crew_quarters_small"
const CORRIDOR := "cosmoteer.corridor"
const ARMOR := "cosmoteer.armor"
const HZ := 60
const DT := 1.0 / HZ
const STALEMATE_TICKS := 120 * HZ
const ACQUIRE_TICKS := 2 * HZ
const NEIGHBORS := [Vector2i.UP, Vector2i.RIGHT, Vector2i.DOWN, Vector2i.LEFT]

var player_design
var enemy_design
var player: Dictionary = {}
var enemy: Dictionary = {}
var events: Array[Dictionary] = []
var projectiles: Array[Dictionary] = []
var pd_beams: Array[Dictionary] = []
var ion_beams: Array[Dictionary] = []
var asteroids: Array[Dictionary] = []
var cargo: Dictionary = {}
var cargo_total := 0
var cargo_capacity := 25
var mined_credits := 0
var mining_goal := 0
var salvage_credits := 0
var player_command := "manual"
var missile_mode := "he"
var tractor_mode := "pull"
var fire_mode := "autofire"
var enemy_surrender_offer := 0
var result := "idle"
var outcome_reason := ""
var mission: Dictionary = {}
var launch_error := ""
var target_uid := -1
var enemy_target_uid := -1
var elapsed := 0.0
var _tick := 0
var _last_hit := 0
var _remaining := 0.0
var _move := Vector2.ZERO
var _turn := 0.0


static func validate_design(design) -> String:
	if design == null or not design.load_error.is_empty():
		return "설계 카탈로그를 불러올 수 없습니다."
	return _launch_issue(_build_ship(design))


func start(design, opponent = null, operation: Dictionary = {}) -> bool:
	result = "idle"
	outcome_reason = ""
	mission = operation.duplicate()
	events.clear()
	projectiles.clear()
	pd_beams.clear()
	ion_beams.clear()
	asteroids.clear()
	cargo.clear()
	cargo_total = 0
	cargo_capacity = 25
	mined_credits = 0
	mining_goal = 0
	salvage_credits = 0
	player_command = "manual"
	tractor_mode = "pull"
	fire_mode = "autofire"
	enemy_surrender_offer = 0
	player.clear()
	enemy.clear()
	elapsed = 0.0
	_tick = 0
	_last_hit = 0
	_remaining = 0.0
	_move = Vector2.ZERO
	_turn = 0.0
	target_uid = -1
	enemy_target_uid = -1
	if opponent == null:
		opponent = _make_opponent(str(mission.get("opponent", "flight")))
	launch_error = validate_design(design)
	if not launch_error.is_empty():
		return false
	launch_error = validate_design(opponent)
	if not launch_error.is_empty():
		launch_error = "상대 함선 · " + launch_error
		return false
	player_design = design
	enemy_design = opponent
	player = _build_ship(design)
	enemy = _build_ship(opponent)
	var half_distance := float(mission.get("distance", 120.0)) * 0.5
	Flight.deploy(player, Vector2(-half_distance, 0), 0.0, design.ship_physics)
	Flight.deploy(enemy, Vector2(half_distance, 0), PI, opponent.ship_physics)
	var start_env := CombatSystems.nebula_environment(mission)
	for s_ref in [player, enemy]:
		s_ref["nebula_linear_damping"] = float(start_env.get("linear_damping_factor", 1.0))
		s_ref["nebula_angular_damping"] = float(start_env.get("angular_damping_factor", 1.0))
	_prepare_engines(player)
	_prepare_engines(enemy)
	cargo_capacity = CombatSystems.cargo_capacity(player)
	mining_goal = int(mission.get("mining_goal", 2500 if mission.get("objective") == "mine" else 0))
	var ast_count := int(mission.get("asteroids", 10 if mission.get("objective") == "mine" else 0))
	if ast_count > 0:
		asteroids = CombatSystems.spawn_asteroid_field(ast_count, Vector2(-half_distance * 0.35, 0.0), maxf(85.0, half_distance * 0.9))
	target_uid = _choose_target(enemy, CombatSystems.WEAPON_IDS if mission.get("objective") == "disarm" else [ARMOR, CombatSystems.ARMOR_2X1, GUN, CombatSystems.LASER_LARGE, CombatSystems.CANNON_MED, CombatSystems.CANNON_LARGE, CombatSystems.CANNON_DECK, CombatSystems.MISSILE_LAUNCHER, CombatSystems.RESONANCE_LANCE] + CombatSystems.BRIDGE_IDS)
	enemy_target_uid = _choose_target(player, CombatSystems.BRIDGE_IDS)
	result = "active"
	return true


func set_missile_mode(mode: String) -> bool:
	if not (mode in ["he", "emp", "nuke", "thermal", "mine"]):
		return false
	missile_mode = mode
	return true


func set_tractor_mode(mode: String) -> bool:
	if not (mode in ["pull", "push", "tether"]):
		return false
	tractor_mode = mode
	return true


func set_fire_mode(mode: String) -> bool:
	if not (mode in ["autofire", "alternating", "salvo", "hold"]):
		return false
	fire_mode = mode
	return true


func accept_enemy_surrender() -> bool:
	if result != "active" or enemy_surrender_offer <= 0:
		return false
	salvage_credits += enemy_surrender_offer
	_finish("win", "enemy_surrender")
	return true


func request_ftl_jump(side: String = "player") -> bool:
	if result != "active":
		return false
	var ship: Dictionary = player if side == "player" else enemy
	var other: Dictionary = enemy if side == "player" else player
	var rep := CombatSystems.execute_tactical_ftl_jump(ship, other)
	if not bool(rep.get("jumped", false)):
		return false
	var from_pos := Vector2(rep.get("from", ship.position))
	var to_pos := Vector2(rep.get("to", ship.position))
	var jdir := (to_pos - from_pos).normalized() if from_pos.distance_squared_to(to_pos) > 0.01 else Vector2.from_angle(float(ship.heading))
	_record("ftl_warp", side, 0, 0)
	events[-1].pos = from_pos
	events[-1].radius = 8.5
	events[-1].jump_dir = jdir
	_record("ftl_warp", side, 0, 0)
	events[-1].pos = to_pos
	events[-1].radius = 9.5
	events[-1].jump_dir = jdir
	_record("blast", side, 0, 0)
	events[-1].pos = from_pos
	events[-1].radius = 7.5
	events[-1].blast_kind = "emp"
	_record("blast", side, 0, 0)
	events[-1].pos = to_pos
	events[-1].radius = 8.5
	events[-1].blast_kind = "emp"
	return true


func set_player_command(cmd: String) -> bool:
	if not (cmd in ["manual", "attack", "standoff", "orbit", "salvage"]):
		return false
	player_command = cmd
	return true


static func _ids_of(ship: Dictionary, id_list: Array) -> Array:
	var out: Array = []
	for id in id_list:
		for uid in ship.ids.get(id, []):
			out.append(uid)
	return out


static func defense_state(ship: Dictionary) -> Dictionary:
	return CombatSystems.shield_summary(ship)


static func _make_opponent(profile: String):
	var opponent := ShipDesign.new()
	if profile == "vanguard":
		opponent.shield_missile_cruiser()
		return opponent
	if profile == "dreadnought":
		opponent.dreadnought_battleship()
		return opponent
	if profile == "prism":
		opponent.prism_flak_destroyer()
		return opponent
	if profile == "imperium":
		opponent.deck_cannon_brawler()
		return opponent
	if profile == "titan":
		opponent.thermal_lance_titan()
		return opponent
	if profile == "carrier":
		opponent.mine_factory_carrier()
		return opponent
	if profile == "miner":
		opponent.deep_space_miner()
		return opponent
	opponent.flight_starter()
	match profile:
		"fast":
			opponent.place("cosmoteer.thruster_med", Vector2i(0, 3), 1)
		"siege":
			opponent.place(CORRIDOR, Vector2i(12, 6))
			opponent.place(GUN, Vector2i(12, 7), 1)
			opponent.place(ARMOR, Vector2i(13, 4))
			opponent.place(ARMOR, Vector2i(14, 5))
	return opponent


func set_flight_input(move: Vector2, turn: float) -> void:
	_move = move.limit_length(1.0) if move.is_finite() else Vector2.ZERO
	_turn = clampf(turn, -1.0, 1.0) if is_finite(turn) else 0.0


func request_boost(enabled: bool) -> bool:
	if result != "active":
		return false
	var changed := false
	for uid in player.ids.get(Special.BOOST, []):
		if Special.set_boost(player, player.parts[uid], enabled):
			_record("boost_on" if enabled else "boost_off", "player", uid, uid)
			changed = true
	return changed


static func propulsion_state(ship: Dictionary) -> Dictionary:
	return Special.summary(ship)


func request_overclock(enabled: bool) -> bool:
	if result != "active" or enabled == player.overclock:
		return false
	if enabled and not EngineRoom.available(player):
		return false
	player.overclock = enabled
	return true


func overclock_state() -> Dictionary:
	return EngineRoom.snapshot(player)


static func grid_world(ship: Dictionary, point: Vector2) -> Vector2:
	return Flight.grid_world(ship, point)


static func part_world(ship: Dictionary, uid: int) -> Vector2:
	var part: Dictionary = ship.parts[uid]
	return grid_world(ship, Vector2(part.cell) + Vector2(part.size) * 0.5)


## A powered ship deploys with its pilot at the controls. Deployment cells
## are transferred from connected reactor reserves, including engine fuel.
static func _prepare_engines(ship: Dictionary) -> void:
	var has_defenses: bool = not _ids_of(ship, CombatSystems.SHIELD_IDS).is_empty() or ship.ids.has(CombatSystems.POINT_DEFENSE)
	if ship.engines.is_empty() and not has_defenses:
		return
	var destinations: Array = []
	for member in ship.crew:
		if member.role == "pilot":
			member.at = member.path[-1]
			member.pos = Vector2(member.at)
			member.path.clear()
			ship.parts[member.station].staffed = 1
			destinations.append(member.station)
			break
	destinations.append_array(ship.engines)
	destinations.append_array(_ids_of(ship, CombatSystems.SHIELD_IDS))
	destinations.append_array(_ids_of(ship, CombatSystems.HYPERDRIVE_IDS))
	destinations.append_array(ship.ids.get(CombatSystems.POINT_DEFENSE, []))
	var reactors := _ids_of(ship, CombatSystems.REACTOR_IDS)
	for uid in destinations:
		var p: Dictionary = ship.parts[uid]
		for rid in reactors:
			var reactor: Dictionary = ship.parts[rid]
			if _path(ship, reactor.cell, uid).is_empty():
				continue
			var requested := int(p.capacity) if p.id == Special.BOOST else (mini(p.capacity, 6000) if p.id == CombatSystems.SHIELD_LARGE else (mini(p.capacity, 3000) if p.id == CombatSystems.SHIELD_SMALL else mini(p.capacity, int(reactor.stats.pickup_quantity))))
			var quantity := mini(int(reactor.energy), requested - int(p.energy))
			p.energy += quantity
			reactor.energy -= quantity
			if CombatSystems.is_bridge(p.id) and p.energy > 0:
				ship.command = true
			if p.energy >= requested:
				break
	for uid in ship.ids.get(Special.BOOST, []):
		Special.update_boost_ready(ship, ship.parts[uid])
	for uid in ship.ids.get(Special.ROCKET, []):
		Special.update_rocket(ship, ship.parts[uid])
	CombatSystems.activate_initial_shields(ship)


func select_target(uid: int) -> bool:
	if result != "active" or not _alive(enemy, uid):
		return false
	target_uid = uid
	return true


## Cosmoteer.Game.Multiplayer.MPInputs.MPSelfDestructPartsInput.Execute + explosive_charge.rules (`DetonateTrigger`):
## Triggers controlled detonation of all live Explosive Charges on the specified ship, severing stages & blasting nearby hulls.
func detonate_explosive_charges(side: String = "player") -> int:
	if result != "active":
		return 0
	var ship: Dictionary = player if side == "player" else enemy
	var other: Dictionary = enemy if side == "player" else player
	var charge_uids: Array = ship.get("ids", {}).get(CombatSystems.EXPLOSIVE_CHARGE, []).duplicate()
	var detonated := 0
	for uid_var in charge_uids:
		var uid := int(uid_var)
		if not _alive(ship, uid):
			continue
		var pos := part_world(ship, uid)
		var part: Dictionary = ship.parts[uid]
		var br := float(part.stats.get("blast_radius", 4.5))
		part.hp = 0.0
		detonated += 1
		_on_part_destroyed(ship, uid, side, uid, pos)
		CombatSystems.apply_area_impulse(ship, pos, br, 160.0)
		if Vector2(other.position).distance_to(pos) <= br * 4.5:
			var ext_dead := CombatSystems.apply_aoe_splash(other, pos, br * 1.6, 1600.0, -1)
			CombatSystems.apply_area_impulse(other, pos, br * 1.6, 120.0)
			for e_uid in ext_dead:
				_on_part_destroyed(other, e_uid, side, e_uid, part_world(other, e_uid))
	return detonated


static func _build_ship(design) -> Dictionary:
	var ship := {
		"parts": {}, "cells": {}, "crew": [], "speed": float(design.crew_speed),
		"shots": 0, "hits": 0, "deliveries": 0, "ids": {}, "command": false,
		"engines": [], "consumers": [], "rocket_graph":{"nozzles":{}, "consumers":{}},
		"design":{"parts":design.parts.duplicate(true),"by_id":design.by_id},
		"blocked_cells": {}
	}
	for item in design.parts:
		var row: Dictionary = design.by_id[item.id]
		var stats: Dictionary = row.stats
		var part: Dictionary = item.duplicate()
		var walk_factor := 0.0
		if item.id == CombatSystems.CONVEYOR:
			walk_factor = 2.0
		elif item.id in [REACTOR, GUN, BRIDGE, BUNK, CORRIDOR] or stats.has("nozzles") or stats.has("special_propulsion") or CombatSystems.is_walkable_expansion(item.id):
			walk_factor = float(row.crew_speed_factor) / float(design.by_id[CORRIDOR].crew_speed_factor)
		part.merge({
			"hp": float(row.max_health), "max_hp": float(row.max_health),
			"stats": stats, "health_type": row.get("health_type", "Operational"),
			"walk_factor": walk_factor,
			"capacity": int(stats.get("battery_capacity", 0)), "energy": 0,
			"shots": 0, "staffed": 0, "clock": 0, "ready": 0, "release": -1,
			"acquired": false, "pickups": 0, "deliveries": 0,
		})
		if CombatSystems.is_reactor(part.id):
			part.energy = part.capacity
		Flight.prepare_part(part, row)
		CombatSystems.prepare_part(part)
		CombatSystems.apply_weapon_overrides(part)
		if part.id in [Special.ROCKET, Special.EXTENDER]:
			part.seats = []
			var source: Dictionary = part.stats.special_propulsion
			for local in source.get("crew_locations", []):
				part.seats.append(Flight.mount_point(part, Vector2(local[0], local[1])))
			for local in source.get("blocked_travel_cells", []):
				var blocked := Flight.mount_point(part, Vector2(local[0] + 0.5, local[1] + 0.5))
				ship.blocked_cells[Vector2i(blocked.floor())] = true
		if not part.nozzles.is_empty():
			ship.engines.append(part.uid)
		if part.id in [Special.EXTENDER, Special.BATTERY, CombatSystems.POINT_DEFENSE, CombatSystems.CAPACITOR, CombatSystems.TRACTOR_BEAM, CombatSystems.MANIPULATOR_BEAM, CombatSystems.SENSOR_ARRAY] or part.id in CombatSystems.HYPERDRIVE_IDS or part.id in CombatSystems.FACTORY_IDS or CombatSystems.is_bridge(part.id) or CombatSystems.is_shield(part.id) or CombatSystems.is_weapon(part.id) or not part.nozzles.is_empty():
			ship.consumers.append(part.uid)
		ship.parts[part.uid] = part
		if not ship.ids.has(part.id):
			ship.ids[part.id] = []
		ship.ids[part.id].append(part.uid)
		for x in part.size.x:
			for y in part.size.y:
				ship.cells[part.cell + Vector2i(x, y)] = part.uid
		if CombatSystems.is_bunk(part.id):
			for berth in int(stats.crew_capacity):
				var tile: Vector2i = part.cell + Vector2i(berth % part.size.x, floori(float(berth) / part.size.x) % part.size.y)
				ship.crew.append({
					"uid": ship.crew.size(), "home": part.uid, "role": "carrier", "at": tile, "pos": Vector2(tile),
					"alive": true, "path": [], "cargo": 0, "station": -1,
					"source": -1, "delivery": -1, "goal": -1, "retry": 0, "seat":null
				})
	# Staff the bridge and weapons from reachable berths, leaving a courier to supply them.
	var available: int = ship.crew.size()
	var assigned := {}
	var phase_groups: Array = [CombatSystems.BRIDGE_IDS, CombatSystems.WEAPON_IDS, [Special.ROCKET], CombatSystems.BRIDGE_IDS]
	for phase in phase_groups.size():
		for id in phase_groups[phase]:
			for uid in ship.ids.get(id, []):
				if available <= 1:
					break
				if assigned.has(uid):
					continue
				var slots: int = ship.parts[uid].stats.special_propulsion.crew_required if id == Special.ROCKET else int(ship.parts[uid].stats.get("crew_required", 1))
				for slot in mini(slots, available - 1):
					var member: Dictionary = {}
					var shortest: Array = []
					var seat: Variant = null
					var seat_tile: Variant = null
					if id == Special.ROCKET and slot < ship.parts[uid].seats.size():
						seat = ship.parts[uid].seats[slot]
						seat_tile = Vector2i(seat.floor())
					for crew in ship.crew:
						if crew.station >= 0:
							continue
						var path := _path(ship, crew.at, uid, seat_tile)
						if not path.is_empty() and (member.is_empty() or path.size() < shortest.size()):
							member = crew
							shortest = path
					if member.is_empty():
						break
					member.station = uid
					member.seat = seat
					member.role = "pilot" if CombatSystems.is_bridge(id) else ("rocket_operator" if id == Special.ROCKET else "gunner")
					member.goal = uid
					member.path = shortest
					assigned[uid] = true
					available -= 1
				if phase == 0 and assigned.has(uid):
					break
	if ship.ids.has(Special.ROCKET) or ship.ids.has(Special.EXTENDER) or ship.ids.has(Special.BATTERY):
		Special.refresh_network(ship)
	if ship.ids.has(CombatSystems.RAILGUN_LAUNCHER):
		CombatSystems.refresh_railguns(ship)
	if ship.ids.has(CombatSystems.CHAINGUN):
		CombatSystems.refresh_chainguns(ship)
	EngineRoom.setup(ship)
	return ship


static func _launch_issue(ship: Dictionary) -> String:
	for pair in [
		[CombatSystems.BUNK_IDS, "승무원 침실"],
		[CombatSystems.BRIDGE_IDS, "조종실"],
		[CombatSystems.REACTOR_IDS, "원자로"],
		[CombatSystems.WEAPON_IDS, "무기"],
	]:
		if _ids_of(ship, pair[0]).is_empty():
			return "%s 부품이 필요합니다." % pair[1]
	if not _connected_hull(ship.cells):
		return "떨어진 부품이 있습니다. 모든 부품의 한 변을 선체와 맞닿게 배치하세요."
	if ship.crew.size() < 3:
		return "조종사·사수·운반원용 침상 3개 이상이 필요합니다."
	var pilot := false
	var gunner := false
	var supply_bridge := false
	var supply_gun := false
	var reactors := _ids_of(ship, CombatSystems.REACTOR_IDS)
	for crew in ship.crew:
		pilot = pilot or crew.role == "pilot"
		gunner = gunner or crew.role == "gunner"
		if crew.role != "carrier":
			continue
		for source in reactors:
			if _path(ship, crew.at, source).is_empty():
				continue
			for worker in ship.crew:
				if worker.station == -1 or _path(ship, ship.parts[source].cell, worker.station).is_empty():
					continue
				supply_bridge = supply_bridge or worker.role == "pilot"
				supply_gun = supply_gun or worker.role == "gunner"
	if not pilot or not gunner:
		return "침실에서 조종실과 레이저까지 통로를 연결하세요."
	if not supply_bridge or not supply_gun:
		return "운반원이 침실에서 원자로를 거쳐 조종실과 레이저에 닿도록 통로를 연결하세요."
	return ""


## Require a single edge-connected launch footprint. During battle disconnected
## sections retain their grid position; only crew paths and systems lose access.
static func _connected_hull(cells: Dictionary) -> bool:
	if cells.is_empty():
		return false
	var origin: Vector2i = cells.keys()[0]
	var queue: Array[Vector2i] = [origin]
	var seen := {origin: true}
	var cursor := 0
	while cursor < queue.size():
		var tile := queue[cursor]
		cursor += 1
		for direction: Vector2i in NEIGHBORS:
			var next := tile + direction
			if cells.has(next) and not seen.has(next):
				seen[next] = true
				queue.append(next)
	return queue.size() == cells.size()


static func _alive(ship: Dictionary, uid: int) -> bool:
	return ship.parts.has(uid) and ship.parts[uid].hp > 0


static func _choose_target(ship: Dictionary, priorities: Array) -> int:
	for id in priorities:
		for uid in ship.ids.get(id, []):
			if _alive(ship, uid):
				return uid
	return -1


## Start and finish inside the relevant rooms. All other cells must be live corridor.
## Returned waypoints exclude the starting cell; floors of adjacent rooms do not connect.
static func _path(ship: Dictionary, origin: Vector2i, goal: int, seat_tile: Variant = null) -> Array:
	var from: int = ship.cells.get(origin, -1)
	if not _alive(ship, from) or not _alive(ship, goal):
		return []
	if from == goal and (seat_tile == null or origin == seat_tile):
		return [origin]
	var queue: Array[Vector2i] = [origin]
	var previous := {origin: origin}
	var index := 0
	while index < queue.size():
		var current := queue[index]
		var current_uid: int = ship.cells[current]
		index += 1
		for direction: Vector2i in NEIGHBORS:
			var next := current + direction
			var uid: int = ship.cells.get(next, -1)
			if previous.has(next) or ship.blocked_cells.has(next) or not _alive(ship, uid):
				continue
			var is_corridor: bool = CombatSystems.is_corridor(ship.parts[uid].id)
			if uid != from and uid != goal and not is_corridor:
				continue
			if uid != current_uid and not is_corridor and not CombatSystems.is_corridor(ship.parts[current_uid].id):
				continue
			previous[next] = current
			if uid == goal and (seat_tile == null or next == seat_tile):
				var route: Array[Vector2i] = []
				while next != origin:
					route.append(next)
					next = previous[next]
				route.reverse()
				return route
			queue.append(next)
	return []


func step(seconds: float) -> void:
	if result != "active" or not is_finite(seconds) or seconds <= 0:
		return
	_remaining += seconds
	var count := floori((_remaining + 1e-10) * HZ)
	_remaining = maxf(0, _remaining - count * DT)
	for i in count:
		if result != "active":
			break
		_tick += 1
		elapsed = _tick * DT
		var ai_mode := str(mission.get("ai", "balanced"))
		if (ai_mode in ["skirmish", "evasive", "cautious"] or bool(mission.get("allow_flee", false))) and CombatSystems.should_ai_flee(enemy):
			ai_mode = "flee"
		var orders := Flight.ai_orders(enemy, player, elapsed, ai_mode)
		var p_move := _move
		var p_turn := _turn
		if player_command != "manual" and p_move == Vector2.ZERO and absf(p_turn) < 0.001:
			var p_orders := _player_autopilot_orders()
			p_move = Vector2(p_orders.x, p_orders.y)
			p_turn = p_orders.z
		Flight.advance(player, p_move, p_turn, DT)
		Flight.advance(enemy, Vector2(orders.x, orders.y), orders.z, DT)
		if Flight.resolve_contact(player, enemy) and player.has("_last_ram"):
			var ram_info: Dictionary = player["_last_ram"]
			player.erase("_last_ram")
			var ram_rep := CombatSystems.apply_ramming_impact(player, enemy, ram_info)
			if bool(ram_rep.get("applied", false)):
				_last_hit = _tick
				_record("hit", "player", int(ram_rep.b_uid), int(ram_rep.b_uid))
				events[-1].pos = Vector2(ram_rep.pos)
				if bool(ram_rep.get("a_destroyed", false)):
					_on_part_destroyed(player, int(ram_rep.a_uid), "enemy", int(ram_rep.a_uid), Vector2(ram_rep.pos))
				if bool(ram_rep.get("b_destroyed", false)):
					_on_part_destroyed(enemy, int(ram_rep.b_uid), "player", int(ram_rep.b_uid), Vector2(ram_rep.pos))
		_fly()
		_resolve()
		if result != "active":
			break
		if not _alive(enemy, target_uid):
			target_uid = _choose_target(enemy, CombatSystems.WEAPON_IDS if mission.get("objective") == "disarm" else CombatSystems.BRIDGE_IDS)
		if not _alive(player, enemy_target_uid):
			enemy_target_uid = _choose_target(player, CombatSystems.BRIDGE_IDS)
		ion_beams.clear()
		_operate(player, enemy, "player", target_uid)
		_operate(enemy, player, "enemy", enemy_target_uid)
		if result == "active" and _tick % HZ == 0 and str(mission.get("objective", "duel")) == "duel":
			var sur := CombatSystems.evaluate_enemy_surrender(player, enemy, elapsed)
			enemy_surrender_offer = int(sur.get("tribute", 0)) if bool(sur.get("surrenders", false)) else 0


func _operate(ship: Dictionary, other: Dictionary, side: String, target: int) -> void:
	for uid in _ids_of(ship, CombatSystems.REACTOR_IDS):
		var part: Dictionary = ship.parts[uid]
		if part.hp <= 0 or part.energy == part.capacity:
			part.clock = 0
			continue
		part.clock += 1
		var r_oc_mult := CombatSystems.reactor_overclock_mult(part.id, bool(ship.get("overclock", false)))
		if part.clock >= maxi(1, roundi(part.stats.production_interval * HZ / maxf(1.0, r_oc_mult))):
			part.energy = mini(part.capacity, part.energy + int(part.stats.production_quantity))
			part.clock = 0
	CombatSystems.tick_capacitor_distribution(ship, DT)
	CombatSystems.tick_crew_self_repair(ship, DT)
	CombatSystems.tick_heat_exchangers(ship, DT)
	if float(ship.get("ftl_cooldown", 0.0)) > 0.0:
		ship["ftl_cooldown"] = maxf(0.0, float(ship.get("ftl_cooldown", 0.0)) - DT)
	var oc_cool := CombatSystems.tick_thermal_overclock_cooling(ship, DT)
	for oc_ign in oc_cool.get("ignited", []):
		_record("fire_start", side, int(oc_ign), int(oc_ign))
		events[-1].pos = part_world(ship, int(oc_ign))
	for id in CombatSystems.BRIDGE_IDS + [Special.ROCKET] + CombatSystems.WEAPON_IDS:
		for uid in ship.ids.get(id, []):
			ship.parts[uid].staffed = 0
	for crew in ship.crew:
		if crew.alive:
			_crew_tick(ship, crew, side)
	ship.command = false
	for uid in _ids_of(ship, CombatSystems.BRIDGE_IDS):
		var part: Dictionary = ship.parts[uid]
		if part.hp <= 0 or part.staffed <= 0 or part.energy <= 0:
			continue
		if float(part.get("control_stun", 0.0)) > 0.0:
			part["control_stun"] = maxf(0.0, float(part.get("control_stun", 0.0)) - DT)
			part.energy = maxi(0, part.energy - maxi(1, roundi(140.0 * DT)))
			if part.energy <= 0:
				continue
		part.clock += 1
		if part.clock >= roundi(part.stats.drain_interval * HZ):
			part.energy = maxi(0, part.energy - int(part.stats.drain_quantity))
			part.clock = 0
		ship.command = ship.command or part.energy > 0
	var env_info := CombatSystems.nebula_environment(mission)
	var range_mult := CombatSystems.sensor_range_mult(ship) * float(env_info.range_mult)
	var eff_fire_mode := fire_mode if side == "player" else "autofire"
	for uid in _ids_of(ship, CombatSystems.PROJECTILE_WEAPON_IDS):
		var gun: Dictionary = ship.parts[uid]
		var need_crew := int(gun.stats.get("crew_required", 1))
		if eff_fire_mode == "hold":
			gun.aim_status = "ready" if (gun.hp > 0 and ship.command) else "offline"
			gun.release = -1
			continue
		if gun.hp <= 0 or bool(gun.get("severed", false)) or gun.staffed < need_crew or not ship.command or gun.energy < gun.stats.min_resources_used or not _alive(other, target):
			gun.aim_status = "offline"
			gun.release = -1
			if gun.id == CombatSystems.CHAINGUN:
				var mag_red := float(gun.get("chaingun_mag_count", 0)) * float(CombatSystems.get_dll_mechanics().get("chaingun_magazine_chain", {}).get("spin_down_reduction_per_mag", 0.04))
				var s_down := maxf(0.05, float(gun.stats.get("spin_down_rate", 0.3)) - mag_red)
				gun.chaingun_spin = maxf(0.0, float(gun.get("chaingun_spin", 0.0)) - s_down * DT)
			continue
		var is_homing := bool(gun.stats.get("homing", false))
		var custom_ov := bool(gun.stats.get("_custom_override", false))
		var active_mode := missile_mode if side == "player" else ("mine" if not ship.ids.get(CombatSystems.FACTORY_MINE, []).is_empty() else "he")
		var warhead := CombatSystems.missile_warhead_profile(active_mode, ship) if gun.id == CombatSystems.MISSILE_LAUNCHER else {}
		var prelim_kind := str(warhead.kind) if not warhead.is_empty() else str(gun.stats.get("weapon_kind", "laser"))
		var ship_oc := bool(ship.get("overclock", false)) and float(gun.get("heat", 0.0)) < 120.0
		var oc_prof: Dictionary = CombatSystems.weapon_overclock_profile(prelim_kind) if ship_oc else {}
		var eff_range := float(gun.stats.range) * float(gun.get("rail_range_mult", 1.0)) * range_mult * float(oc_prof.get("range_mult", 1.0))
		if not warhead.is_empty() and not custom_ov:
			eff_range = float(warhead.range) * range_mult * float(oc_prof.get("range_mult", 1.0))
		if is_homing:
			var muzzle_pos := grid_world(ship, gun.mount_local)
			var target_pos := part_world(other, target)
			if muzzle_pos.distance_to(target_pos) > eff_range:
				gun.aim_status = "out_of_range"
				gun.release = -1
				continue
			gun.aim_status = "ready"
			gun.turret_angle_local = gun.rest_angle
		elif not Flight.aim(ship, other, gun, target, DT):
			gun.release = -1
			if gun.id == CombatSystems.CHAINGUN:
				var mag_red := float(gun.get("chaingun_mag_count", 0)) * float(CombatSystems.get_dll_mechanics().get("chaingun_magazine_chain", {}).get("spin_down_reduction_per_mag", 0.04))
				var s_down := maxf(0.05, float(gun.stats.get("spin_down_rate", 0.3)) - mag_red)
				gun.chaingun_spin = maxf(0.0, float(gun.get("chaingun_spin", 0.0)) - s_down * DT)
			continue
		if gun.id == CombatSystems.CHAINGUN:
			gun.chaingun_spin = minf(1.0, float(gun.get("chaingun_spin", 0.0)) + float(gun.stats.get("spin_up_rate", 0.45)) * DT)
		if not gun.acquired:
			gun.acquired = true
			if side == "enemy":
				gun.ready = _tick + ACQUIRE_TICKS
		if gun.release < 0:
			if _tick < gun.ready:
				continue
			var base_interval := float(gun.stats.fire_interval) * float(gun.get("rail_reload_mult", 1.0)) * CombatSystems.factory_reload_mult(ship, gun.id, active_mode)
			if gun.id == CombatSystems.CHAINGUN:
				base_interval = CombatSystems.chaingun_fire_interval(float(gun.stats.fire_interval), float(gun.get("chaingun_spin", 0.0)), ship_oc, float(gun.stats.get("fire_interval_min", 0.05))) * CombatSystems.factory_reload_mult(ship, gun.id, active_mode)
			base_interval *= float(oc_prof.get("fire_interval_mult", 1.0))
			if eff_fire_mode == "alternating":
				var alt_map: Dictionary = ship.get("_alt_gate", {})
				var gate_t := int(alt_map.get(gun.id, 0))
				if _tick < gate_t:
					continue
				var same_cnt := maxi(1, ship.ids.get(gun.id, []).size())
				alt_map[gun.id] = _tick + maxi(2, roundi(base_interval * HZ / float(same_cnt)))
				ship["_alt_gate"] = alt_map
			elif eff_fire_mode == "salvo":
				var sibling_wait := false
				for sib_uid in ship.ids.get(gun.id, []):
					if int(sib_uid) == int(uid):
						continue
					var sib: Dictionary = ship.parts[sib_uid]
					if sib.hp > 0 and sib.release < 0 and int(sib.ready) > _tick and (int(sib.ready) - _tick) <= 15:
						sibling_wait = true
						break
				if sibling_wait:
					continue
			gun.release = _tick + roundi(gun.stats.fire_delay * HZ)
			gun.ready = _tick + maxi(1, roundi(base_interval * HZ))
		if _tick >= gun.release:
			gun.release = -1
			var pivot_world := grid_world(ship, gun.mount_local)
			var base_dir := Vector2.from_angle(ship.heading + gun.turret_angle_local)
			var dist_to_tgt := pivot_world.distance_to(part_world(other, target))
			var spent := mini(gun.energy, int(gun.stats.battery_per_shot))
			gun.energy -= spent
			var use_wh := (not warhead.is_empty()) and (not custom_ov)
			var eff_speed := (float(warhead.speed) if use_wh else float(gun.stats.projectile_speed) * float(gun.get("rail_speed_mult", 1.0))) * float(oc_prof.get("speed_mult", 1.0))
			var dmg_mult := float(gun.get("rail_damage_mult", 1.0)) * float(oc_prof.get("damage_mult", 1.0))
			var bolt_kind := prelim_kind
			var m_accel := CombatSystems.missile_acceleration(bolt_kind)
			var init_speed := eff_speed * CombatSystems.missile_launch_speed_factor() if (is_homing and m_accel > 0.0) else eff_speed
			var burst_n: int = maxi(1, int(oc_prof.get("burst_count", 1)))
			var pen_override := float(oc_prof.get("penetration_override", -1.0))
			var pen_val := pen_override if pen_override >= 0.0 else float(gun.stats.get("penetration", CombatSystems.projectile_penetration(bolt_kind, dmg_mult)))
			var aoe_val := maxf(float(warhead.aoe_radius) if use_wh else float(gun.stats.get("aoe_radius", 0.0)), float(oc_prof.get("aoe_radius", 0.0)))
			var sh_mult_val := (float(warhead.shield_damage_mult) if use_wh else float(gun.stats.get("shield_damage_mult", 1.0))) * float(oc_prof.get("shield_mult", 1.0))
			var wh_key := active_mode if gun.id == CombatSystems.MISSILE_LAUNCHER else ""
			if ship_oc:
				gun["heat"] = minf(135.0, float(gun.get("heat", 0.0)) + float(oc_prof.get("sim_heat", 10.0)))
			for b_idx in burst_n:
				var spread := (float(b_idx) - float(burst_n - 1) * 0.5) * 0.04
				var direction := base_dir.rotated(spread)
				var m_fl := WeaponRigs.muzzle_local_offset(str(gun.id), int(gun.shots), wh_key)
				var safe_fwd := minf(m_fl.x, maxf(0.15, dist_to_tgt * 0.42))
				var muzzle := WeaponRigs.muzzle_world_from_pivot(pivot_world, direction, Vector2(safe_fwd, m_fl.y), 1.0, 0.0)
				gun["last_shot_tick"] = _tick
				gun.shots += 1
				ship.shots += 1
				projectiles.append({
					"side": side, "source_uid": uid, "target_uid": target, "aim_uid": target, "progress": 0.0,
					"kind": bolt_kind,
					"overclocked": ship_oc,
					"shrapnel_cone": bool(oc_prof.get("shrapnel_cone", false)),
					"crew_stun_radius": float(oc_prof.get("crew_stun_radius", 0.0)),
					"crew_stun_duration": float(oc_prof.get("crew_stun_duration", 0.0)),
					"control_stun": float(oc_prof.get("control_stun", 0.0)),
					"homing": is_homing and not bool(warhead.get("is_mine", false)),
					"is_mine": bool(warhead.get("is_mine", false)),
					"proximity": float(warhead.get("proximity", 0.0)),
					"turn_rate": deg_to_rad(float(gun.stats.get("turn_rate_deg", 0.0))),
					"hp": float(gun.stats.get("missile_hp", 0.0)),
					"shield_damage_mult": sh_mult_val,
					"shield_energy_drain": int(warhead.shield_energy_drain) if not warhead.is_empty() else int(gun.stats.get("shield_energy_drain", 0)),
					"emp_aoe": bool(warhead.get("emp_aoe", false)),
					"pierce": int(gun.stats.get("pierce", 0)),
					"penetration": pen_val,
					"aoe_radius": aoe_val,
					"hit_uids": {},
					"ignite": float(warhead.ignite) if use_wh else float(gun.stats.get("ignite_intensity", 0.0)),
					"pos": muzzle, "previous_pos": muzzle,
					"velocity": Flight.point_velocity(ship, muzzle) + direction * init_speed,
					"travelled": 0.0, "range": eff_range,
					"speed": init_speed,
					"max_speed": eff_speed,
					"accel": m_accel,
					"power": float(spent) / gun.stats.battery_per_shot,
					"damage": (float(warhead.damage) if use_wh else float(gun.stats.damage) * float(gun.get("rail_damage_mult", 1.0))) * float(oc_prof.get("damage_mult", 1.0)),
					"structural_damage": (float(warhead.structural_damage) if use_wh else float(gun.stats.structural_damage) * float(gun.get("rail_damage_mult", 1.0))) * float(oc_prof.get("damage_mult", 1.0)),
				})
				CombatSystems.apply_weapon_recoil(ship, muzzle, direction, bolt_kind, dmg_mult)
				_record("shot", side, uid, target)
				events[-1].pos = muzzle
				events[-1].muzzle_angle = direction.angle()
				events[-1].weapon_id = str(gun.id)
				events[-1].warhead = wh_key
	var active_ions: Array[Dictionary] = []
	if eff_fire_mode != "hold":
		active_ions = CombatSystems.tick_ion_beams(ship, other, side, target, DT)
	active_ions.append_array(CombatSystems.tick_tractor_beams(ship, other, side, DT, tractor_mode if side == "player" else "pull"))
	active_ions.append_array(CombatSystems.tick_manipulator_beams(ship, side, DT))
	if side == "player" and not asteroids.is_empty():
		var mine_rep := CombatSystems.tick_asteroid_mining(ship, asteroids, side, DT, mission.get("objective") == "mine")
		active_ions.append_array(mine_rep.beams)
		var earned := roundi(float(mine_rep.credits))
		if earned > 0:
			mined_credits += earned
			_last_hit = _tick
		for rkey in mine_rep.harvested:
			var room := maxi(0, cargo_capacity - cargo_total)
			var take := mini(room, int(mine_rep.harvested[rkey]))
			if take > 0:
				cargo[rkey] = int(cargo.get(rkey, 0)) + take
				cargo_total += take
				_record("mine", side, 0, 0)
	for beam in active_ions:
		ion_beams.append(beam)
		if beam.hit_kind == "shield":
			_last_hit = _tick
			if beam.collapsed:
				_record("shield_down", side, int(beam.hit_uid), target)
				events[-1].pos = beam.to
		elif beam.hit_kind == "hull":
			_last_hit = _tick
			if beam.ignited:
				_record("fire_start", "enemy" if side == "player" else "player", int(beam.hit_uid), int(beam.hit_uid))
				events[-1].pos = beam.to
			if beam.destroyed:
				_on_part_destroyed(other, int(beam.hit_uid), side, target, beam.to)
		if _tick % 18 == 0:
			ship.shots += 1
			if beam.hit_kind != "miss":
				ship.hits += 1
			_record("shot", side, int(beam.source_uid), target)
	var fire_report := CombatSystems.tick_fires(ship, DT)
	CombatSystems.tick_statuses(ship, DT)
	CombatSystems.diffuse_cell_heat(ship, DT)
	for ext_uid in fire_report.extinguished:
		_record("fire_out", side, int(ext_uid), int(ext_uid))
	for ign_uid in fire_report.get("ignited", []):
		_record("fire_start", side, int(ign_uid), int(ign_uid))
		events[-1].pos = part_world(ship, int(ign_uid))
	for dead_uid in fire_report.destroyed:
		var attacker := "enemy" if side == "player" else "player"
		_on_part_destroyed(ship, int(dead_uid), attacker, int(dead_uid), part_world(ship, int(dead_uid)))
	CombatSystems.tick_shields(ship, DT)
	var neb_drain := float(env_info.shield_drain_dps)
	if neb_drain > 0.0:
		for suid in _ids_of(ship, CombatSystems.SHIELD_IDS):
			var sp: Dictionary = ship.parts[suid]
			if sp.get("shield_active", false):
				CombatSystems.apply_shield_damage(sp, neb_drain * DT)
	if bool(env_info.get("lightning", false)):
		var strike := CombatSystems.tick_ion_storm_lightning(ship, side, DT, _tick)
		if bool(strike.get("struck", false)):
			for arc in strike.get("arcs", []):
				pd_beams.append(arc)
			var storm_attacker := "enemy" if side == "player" else "player"
			for suid in strike.get("shields_collapsed", []):
				_record("shield_down", storm_attacker, int(suid), int(suid))
				events[-1].pos = part_world(ship, int(suid))
			for duid in strike.get("destroyed", []):
				_on_part_destroyed(ship, int(duid), storm_attacker, int(duid), part_world(ship, int(duid)))
	if bool(mission.get("solar_hazard", false)):
		var sun_rep := CombatSystems.tick_solar_corona_hazard(ship, Vector2(0.0, 1.0), DT)
		var sun_attacker := "enemy" if side == "player" else "player"
		for c_suid in sun_rep.get("shields_collapsed", []):
			_record("shield_down", sun_attacker, int(c_suid), int(c_suid))
			events[-1].pos = part_world(ship, int(c_suid))
		for s_ign in sun_rep.get("ignited", []):
			_record("fire_start", side, int(s_ign), int(s_ign))
			events[-1].pos = part_world(ship, int(s_ign))
		for s_dead in sun_rep.get("destroyed", []):
			_on_part_destroyed(ship, int(s_dead), sun_attacker, int(s_dead), part_world(ship, int(s_dead)))
	var pd_shots := CombatSystems.tick_point_defense(ship, side, projectiles, DT)
	pd_shots.append_array(CombatSystems.tick_flak_defense(ship, side, projectiles, DT))
	if not pd_shots.is_empty():
		var killed_indices: Array[int] = []
		for s in pd_shots:
			pd_beams.append({"from": s.from, "to": s.to, "side": side, "ttl": 0.14})
			if s.killed and not (int(s.proj_index) in killed_indices):
				killed_indices.append(int(s.proj_index))
				_record("intercept", side, int(s.pd_uid), int(s.pd_uid))
				events[-1].pos = s.to
		killed_indices.sort()
		killed_indices.reverse()
		for idx in killed_indices:
			if idx >= 0 and idx < projectiles.size():
				projectiles.remove_at(idx)
	for uid in ship.ids.get(Special.BOOST, []):
		Special.update_boost_ready(ship, ship.parts[uid])
	for uid in ship.ids.get(Special.ROCKET, []):
		Special.update_rocket(ship, ship.parts[uid])


func _crew_tick(ship: Dictionary, crew: Dictionary, side: String) -> void:
	if float(crew.get("stun", 0.0)) > 0.0:
		crew["stun"] = maxf(0.0, float(crew.get("stun", 0.0)) - DT)
		return
	if crew.station >= 0 and not _alive(ship, crew.station):
		crew.station = -1
		crew.role = "carrier"
		crew.seat = null
	if not crew.path.is_empty():
		var next: Vector2i = crew.path[0]
		# An interrupted leg retreats continuously to the previous intact tile.
		if not _alive(ship, ship.cells[next]):
			crew.pos = Vector2(crew.pos).move_toward(Vector2(crew.at), ship.speed * DT)
			if crew.pos.is_equal_approx(Vector2(crew.at)):
				crew.path.clear()
				crew.goal = -1
			return
		var floor_id: int = ship.cells[crew.at]
		var factor: float = CombatSystems.crew_step_speed_factor(ship.parts[floor_id], next - crew.at)
		crew.pos = Vector2(crew.pos).move_toward(Vector2(next), ship.speed * factor * DT)
		if not crew.pos.is_equal_approx(Vector2(next)):
			return
		crew.at = next
		crew.path.pop_front()
		if not crew.path.is_empty():
			return
	if crew.station >= 0:
		var seat_tile: Variant = Vector2i(crew.seat.floor()) if crew.seat != null else null
		if ship.cells[crew.at] == crew.station and (seat_tile == null or crew.at == seat_tile):
			if crew.seat != null:
				var seat_pos: Vector2 = crew.seat - Vector2(0.5, 0.5)
				crew.pos = Vector2(crew.pos).move_toward(seat_pos, ship.speed * ship.parts[crew.station].walk_factor * DT)
				if not crew.pos.is_equal_approx(seat_pos):
					return
			ship.parts[crew.station].staffed += 1
		elif _tick >= crew.retry:
			crew.path = _path(ship, crew.at, crew.station, seat_tile)
			crew.retry = _tick + HZ / 2
		return
	if crew.goal >= 0 and ship.cells[crew.at] == crew.goal:
		if crew.goal == crew.source and _alive(ship, crew.source):
			var reactor: Dictionary = ship.parts[crew.source]
			var quantity: int = reactor.stats.pickup_quantity
			if reactor.energy >= quantity:
				reactor.energy -= quantity
				reactor.pickups += 1
				crew.cargo = quantity
			crew.source = -1
		elif crew.goal == crew.delivery and _alive(ship, crew.delivery) and crew.cargo > 0 and not Special.outlets(ship, crew.delivery).is_empty():
			var consumer: Dictionary = ship.parts[crew.delivery]
			var accepted := Special.deliver(ship, Special.outlets(ship, crew.delivery), crew.cargo)
			if consumer.stats.has("special_propulsion"):
				crew.cargo -= accepted
			else:
				# Ordinary batteries follow LoseExcessOnDelivery from resource rules.
				crew.cargo = 0
			if accepted > 0:
				consumer.deliveries += 1
				ship.deliveries += 1
				_record("delivery", side, crew.delivery, crew.delivery)
			crew.delivery = -1
		crew.goal = -1
	if crew.cargo > 0 and not Special.outlets(ship, crew.delivery).is_empty():
		var route := _path(ship, crew.at, crew.delivery)
		if not route.is_empty():
			crew.path = route
			crew.goal = crew.delivery
			return
	crew.delivery = -1
	crew.source = -1
	if _tick >= crew.retry:
		_find_job(ship, crew)
		crew.retry = _tick + HZ / 2


func _find_job(ship: Dictionary, crew: Dictionary) -> void:
	# Compare storage including cells reserved by other couriers so parallel
	# deliveries can serve different consumers. An empty bridge has precedence.
	var best := INF
	for uid in ship.consumers:
		var consumer: Dictionary = ship.parts[uid]
		var stores := Special.outlets(ship, uid)
		if stores.is_empty():
			continue
		var promised := Special.total(ship, stores, "energy")
		var room := Special.total(ship, stores, "capacity")
		var has_staff: bool = not consumer.nozzles.is_empty() or consumer.id in [Special.BATTERY, Special.EXTENDER, CombatSystems.POINT_DEFENSE, CombatSystems.CAPACITOR, CombatSystems.TRACTOR_BEAM, CombatSystems.MANIPULATOR_BEAM, CombatSystems.SENSOR_ARRAY] or consumer.id in CombatSystems.HYPERDRIVE_IDS or consumer.id in CombatSystems.FACTORY_IDS or CombatSystems.is_shield(consumer.id)
		for other in ship.crew:
			if not other.alive:
				continue
			has_staff = has_staff or other.station == uid
			if other.uid != crew.uid and other.delivery >= 0 and Special.overlaps(stores, Special.outlets(ship, other.delivery)):
				if other.cargo > 0:
					promised += int(other.cargo)
				elif _alive(ship, other.source):
					promised += int(ship.parts[other.source].stats.pickup_quantity)
		if not has_staff:
			continue
		var threshold: int = consumer.stats.get("resupply_threshold", 1)
		if room - promised < threshold:
			continue
		var priority: float = float(promised) / room
		if CombatSystems.is_bridge(consumer.id):
			priority += -2.0 if promised == 0 else 1.0
		elif consumer.id == CombatSystems.CAPACITOR:
			priority += 0.65
		var power_sources: Array = _ids_of(ship, CombatSystems.REACTOR_IDS)
		if consumer.id != CombatSystems.CAPACITOR:
			for cap_uid in ship.ids.get(CombatSystems.CAPACITOR, []):
				if int(ship.parts[cap_uid].energy) >= 1000:
					power_sources.append(cap_uid)
		var sources: Array = [-1] if crew.cargo > 0 else power_sources
		for source in sources:
			var goal: int = uid if source == -1 else source
			var route := _path(ship, crew.at, goal)
			if route.is_empty():
				continue
			var cost := float(route.size())
			if source != -1:
				var reactor: Dictionary = ship.parts[source]
				var available: int = reactor.energy
				for other in ship.crew:
					if other.alive and other.uid != crew.uid and other.source == source:
						available -= int(reactor.stats.pickup_quantity)
				if available < reactor.stats.pickup_quantity:
					continue
				var onward := _path(ship, route[-1], uid)
				if onward.is_empty():
					continue
				cost += onward.size()
			var score: float = priority + cost / 10000.0
			if score < best:
				best = score
				crew.source = source
				crew.delivery = uid
				crew.goal = goal
				crew.path = route


func _fly() -> void:
	for j in range(pd_beams.size() - 1, -1, -1):
		pd_beams[j].ttl = float(pd_beams[j].ttl) - DT
		if pd_beams[j].ttl <= 0.0:
			pd_beams.remove_at(j)
	CombatSystems.apply_mine_repulsion(projectiles, DT)
	var spawned_shrapnel: Array[Dictionary] = []
	for i in range(projectiles.size() - 1, -1, -1):
		var bolt := projectiles[i]
		var victim := enemy if bolt.side == "player" else player
		var actor := player if bolt.side == "player" else enemy
		var dt := minf(DT, (bolt.range - bolt.travelled) / maxf(1.0, float(bolt.speed)))
		if bolt.get("is_mine", false):
			var mage := float(bolt.get("mine_age", 0.0)) + dt
			bolt["mine_age"] = mage
			if mage > 0.35:
				bolt.velocity = Vector2(bolt.velocity) * exp(-1.5 * dt)
				bolt.speed = maxf(6.0, Vector2(bolt.velocity).length())
			if mage >= 0.5 and float(bolt.speed) <= 30.0:
				bolt["mine_armed"] = true
			var to_enemy: Vector2 = Vector2(victim.position) - Vector2(bolt.pos)
			var dist_e := to_enemy.length()
			var prox := float(bolt.get("proximity", 20.0))
			if bool(bolt.get("mine_armed", false)) and dist_e <= prox:
				spawned_shrapnel.append_array(CombatSystems.spawn_mine_shrapnel(bolt))
				_record("blast", bolt.side, bolt.source_uid, bolt.target_uid)
				events[-1].pos = Vector2(bolt.pos)
				events[-1].radius = 6.0
				events[-1].blast_kind = "he"
				projectiles.remove_at(i)
				continue
			elif dist_e <= prox and dist_e > 0.01:
				bolt.velocity = to_enemy.normalized() * maxf(24.0, float(bolt.speed))
		elif bolt.get("homing", false):
			var accel := float(bolt.get("accel", 0.0))
			if accel > 0.0:
				bolt["speed"] = minf(float(bolt.get("max_speed", bolt.speed)), float(bolt.speed) + accel * dt)
			var lock_uid: int = int(bolt.target_uid)
			if not _alive(victim, lock_uid):
				lock_uid = _choose_target(victim, [BRIDGE] + CombatSystems.WEAPON_IDS)
				bolt.target_uid = lock_uid
			if _alive(victim, lock_uid):
				var t_pos := part_world(victim, lock_uid)
				var lead_max := float(CombatSystems.get_dll_mechanics().get("homing", {}).get("lead_max_seconds", 0.85))
				var t_lead := clampf(t_pos.distance_to(Vector2(bolt.pos)) / maxf(10.0, float(bolt.speed)), 0.0, lead_max)
				var desired := (t_pos + Vector2(victim.velocity) * t_lead - Vector2(bolt.pos)).angle()
				var vel: Vector2 = bolt.velocity
				var cur_angle := vel.angle() if vel.length_squared() > 1e-6 else desired
				var max_step := float(bolt.get("turn_rate", 2.0)) * dt
				var next_angle := cur_angle + clampf(wrapf(desired - cur_angle, -PI, PI), -max_step, max_step)
				bolt.velocity = Vector2.from_angle(next_angle) * float(bolt.speed)
		bolt.previous_pos = bolt.pos
		bolt.pos += Vector2(bolt.velocity) * dt
		bolt.travelled = minf(bolt.range, bolt.travelled + bolt.speed * dt)
		bolt.progress = bolt.travelled / bolt.range
		var shield_hit := CombatSystems.intercept_shield(victim, bolt.previous_pos, bolt.pos, bool(bolt.get("is_mine", false)))
		if not shield_hit.is_empty():
			projectiles.remove_at(i)
			var shield_uid: int = shield_hit.uid
			var shield_part: Dictionary = victim.parts[shield_uid]
			var s_dmg := float(bolt.damage) * float(bolt.power) * float(bolt.get("shield_damage_mult", 1.0))
			var collapsed := CombatSystems.apply_shield_damage(shield_part, s_dmg, int(bolt.get("shield_energy_drain", 0)))
			if str(bolt.get("kind", "")) == "missile_thermal":
				CombatSystems.apply_thermal_missile_heat(victim, shield_uid, true)
			if bool(bolt.get("shrapnel_cone", false)):
				var s_bolt: Dictionary = bolt.duplicate()
				s_bolt["pos"] = shield_hit.pos
				spawned_shrapnel.append_array(CombatSystems.spawn_large_cannon_overclock_shrapnel(s_bolt))
			actor.hits += 1
			_last_hit = _tick
			_record("shield_hit", bolt.side, shield_uid, bolt.target_uid)
			events[-1].pos = shield_hit.pos
			if collapsed:
				_record("shield_down", bolt.side, shield_uid, bolt.target_uid)
				events[-1].pos = shield_hit.pos
			continue
		var contact := Flight.trace(victim, bolt.previous_pos, bolt.pos)
		if contact.is_empty():
			if bolt.progress >= 1.0:
				projectiles.remove_at(i)
				actor.misses += 1
				_record("miss", bolt.side, bolt.source_uid, bolt.target_uid)
			continue
		var uid: int = contact.uid
		var hit_uids: Dictionary = bolt.get("hit_uids", {})
		if hit_uids.has(uid):
			if bolt.progress >= 1.0:
				projectiles.remove_at(i)
			continue
		hit_uids[uid] = true
		var part: Dictionary = victim.parts[uid]
		var damage: float = (bolt.structural_damage if part.health_type == "Structural" else bolt.damage) * CombatSystems.damage_multiplier(part)
		var applied_dmg := damage * float(bolt.power)
		part.hp = maxf(0.0, part.hp - applied_dmg)
		CombatSystems.apply_status_hit(part, str(bolt.get("kind", "")))
		var bkind := str(bolt.get("kind", ""))
		if bkind in ["cannon", "cannon_large", "cannon_deck", "railgun"]:
			CombatSystems.apply_hit_impulse(victim, Vector2(bolt.velocity), applied_dmg, "railgun_scale" if bkind == "railgun" else "cannon_scale")
		# Cosmoteer.Bullets.Hits.BulletPenetratingHit: deplete penetration budget by part resistance
		var pen_left := float(bolt.get("penetration", 0.0))
		var pen_res := CombatSystems.part_penetration_resistance(part.id)
		var pierce_left := int(bolt.get("pierce", 0))
		var continues := false
		if part.hp <= 0.0 and pen_left > pen_res:
			bolt["penetration"] = pen_left - pen_res
			continues = true
		elif pierce_left > 0:
			bolt["pierce"] = pierce_left - 1
			bolt["penetration"] = maxf(0.0, pen_left - pen_res)
			continues = true
		if not continues:
			projectiles.remove_at(i)
		actor.hits += 1
		_last_hit = _tick
		_record("hit", bolt.side, uid, bolt.target_uid)
		events[-1].pos = contact.pos
		events[-1].weapon_kind = bkind
		var ignite := float(bolt.get("ignite", 0.0))
		if part.hp > 0.0 and ignite > 0.0 and CombatSystems.ignite_part(part, ignite):
			_record("fire_start", "enemy" if bolt.side == "player" else "player", uid, uid)
			events[-1].pos = contact.pos
		if bkind == "missile_thermal":
			var th_rep := CombatSystems.apply_thermal_missile_heat(victim, uid, false)
			for th_uid in th_rep.get("ignited", []):
				_record("fire_start", "enemy" if bolt.side == "player" else "player", int(th_uid), int(th_uid))
				events[-1].pos = part_world(victim, int(th_uid))
		if bkind == "mine":
			spawned_shrapnel.append_array(CombatSystems.spawn_mine_shrapnel(bolt))
		if bool(bolt.get("shrapnel_cone", false)):
			var h_bolt: Dictionary = bolt.duplicate()
			h_bolt["pos"] = contact.pos
			spawned_shrapnel.append_array(CombatSystems.spawn_large_cannon_overclock_shrapnel(h_bolt))
		if float(bolt.get("crew_stun_radius", 0.0)) > 0.0:
			CombatSystems.apply_deck_cannon_crew_stun(victim, contact.pos, float(bolt.get("crew_stun_radius", 9.0)), float(bolt.get("crew_stun_duration", 1.5)))
		if float(bolt.get("control_stun", 0.0)) > 0.0 and CombatSystems.is_bridge(part.id):
			part["control_stun"] = maxf(float(part.get("control_stun", 0.0)), float(bolt.get("control_stun", 2.5)))
		if part.hp == 0:
			_on_part_destroyed(victim, uid, bolt.side, bolt.target_uid, contact.pos)
		var aoe_r := float(bolt.get("aoe_radius", 0.0))
		if aoe_r > 0.1:
			_record("blast", bolt.side, uid, bolt.target_uid)
			events[-1].pos = contact.pos
			events[-1].radius = aoe_r
			events[-1].blast_kind = "emp" if bool(bolt.get("emp_aoe", false)) else ("nuke" if str(bolt.get("kind", "")) == "missile_nuke" else "he")
			if bool(bolt.get("emp_aoe", false)):
				var emp_rep := CombatSystems.apply_emp_drain(victim, contact.pos, aoe_r)
				for c_suid in emp_rep.get("shields_collapsed", []):
					_record("shield_down", bolt.side, int(c_suid), bolt.target_uid)
					events[-1].pos = part_world(victim, int(c_suid))
				var emp_imp := float(CombatSystems.get_dll_mechanics().get("area_impulse", {}).get("emp_impulse", 100.0))
				CombatSystems.apply_area_impulse(victim, contact.pos, aoe_r, emp_imp)
			else:
				var imp_cfg: Dictionary = CombatSystems.get_dll_mechanics().get("area_impulse", {})
				var imp_mag := float(imp_cfg.get("nuke_impulse", 360.0)) if str(bolt.get("kind", "")) == "missile_nuke" else float(imp_cfg.get("he_impulse", 120.0))
				CombatSystems.apply_area_impulse(victim, contact.pos, aoe_r, imp_mag)
				var splash_dead := CombatSystems.apply_aoe_splash(victim, contact.pos, aoe_r, float(bolt.damage) * float(bolt.power) * 0.45, uid)
				for s_uid in splash_dead:
					_on_part_destroyed(victim, s_uid, bolt.side, bolt.target_uid, part_world(victim, s_uid))
	if not spawned_shrapnel.is_empty():
		projectiles.append_array(spawned_shrapnel)


func _on_part_destroyed(victim: Dictionary, uid: int, attacker_side: String, target: int, pos: Vector2) -> void:
	var part: Dictionary = victim.parts[uid]
	part.staffed = 0
	part.energy = 0
	part["fire"] = 0.0
	for crew in victim.crew:
		var tile := Vector2i(Vector2(crew.pos).round())
		if victim.cells.get(tile, -1) == uid or victim.cells[crew.at] == uid:
			crew.alive = false
			crew.cargo = 0
			crew.path.clear()
	if part.id in [Special.ROCKET, Special.EXTENDER, Special.BATTERY]:
		Special.refresh_network(victim)
	if part.id in CombatSystems.RAILGUN_PART_IDS:
		CombatSystems.refresh_railguns(victim)
	if part.id in [CombatSystems.CHAINGUN, CombatSystems.CHAINGUN_MAG]:
		CombatSystems.refresh_chainguns(victim)
	if part.id == Special.BOOST and part.boost_active:
		Special.set_boost(victim, part, false)
	var newly_severed := CombatSystems.refresh_structural_contiguity(victim)
	for sev_uid in newly_severed:
		_record("severed", attacker_side, sev_uid, target)
		events[-1].pos = part_world(victim, sev_uid)
	Flight.refresh_mass(victim)
	if victim == enemy and attacker_side == "player":
		var row: Dictionary = victim.design.by_id.get(part.id, {})
		salvage_credits += roundi(float(CombatSystems.part_salvage_value(row)) * CombatSystems.salvage_multiplier(player))
	_record("destroyed", attacker_side, uid, target)
	events[-1].pos = pos
	if part.id == CombatSystems.EXPLOSIVE_CHARGE:
		var br := float(part.stats.get("blast_radius", 4.5))
		var bd := float(part.stats.get("blast_damage", 2400.0))
		_record("blast", attacker_side, uid, target)
		events[-1].pos = pos
		events[-1].radius = br
		events[-1].blast_kind = "he"
		var chain_dead := CombatSystems.apply_aoe_splash(victim, pos, br, bd, uid)
		for c_uid in chain_dead:
			_on_part_destroyed(victim, c_uid, attacker_side, target, part_world(victim, c_uid))
	elif part.id in [CombatSystems.RESONANCE_LANCE, CombatSystems.THERMAL_BATTERY]:
		var bloom := CombatSystems.apply_destroyed_thermal_bloom(victim, uid)
		for b_uid in bloom.get("ignited", []):
			_record("fire_start", "enemy" if victim == player else "player", int(b_uid), int(b_uid))
			events[-1].pos = part_world(victim, int(b_uid))
	elif CombatSystems.is_reactor(part.id) and not part.get("_melted", false):
		part["_melted"] = true
		var rm: Dictionary = CombatSystems.reactor_meltdown_profile(part.id)
		var mr := float(rm.get("sim_radius", 4.2))
		var md := float(rm.get("sim_damage", 2600.0))
		var m_ignite := float(rm.get("ignite", 0.85))
		_record("blast", attacker_side, uid, target)
		events[-1].pos = pos
		events[-1].radius = mr
		events[-1].blast_kind = "meltdown"
		CombatSystems.apply_hit_impulse(victim, Vector2(victim.position) - pos, md, "meltdown_scale")
		var melt_imp := float(CombatSystems.get_dll_mechanics().get("area_impulse", {}).get("meltdown_impulse", 280.0))
		CombatSystems.apply_area_impulse(victim, pos, mr, melt_imp)
		var melt_dead := CombatSystems.apply_aoe_splash(victim, pos, mr, md, uid)
		for nuid in victim.parts:
			var np: Dictionary = victim.parts[nuid]
			if float(np.hp) > 0.0 and part_world(victim, int(nuid)).distance_to(pos) <= mr:
				CombatSystems.ignite_part(np, m_ignite)
		for m_uid in melt_dead:
			_on_part_destroyed(victim, m_uid, attacker_side, target, part_world(victim, m_uid))


func _resolve() -> void:
	var ours := _choose_target(player, CombatSystems.BRIDGE_IDS) >= 0
	var theirs := _choose_target(enemy, CombatSystems.BRIDGE_IDS) >= 0
	match mission.get("objective", "duel"):
		"mine":
			if not ours:
				_finish("loss", "own_bridge")
			elif mining_goal > 0 and mined_credits >= mining_goal:
				_finish("win", "mined")
			elif not theirs:
				_finish("win", "enemy_bridge")
			return
		"survive":
			if not ours:
				_finish("loss", "own_bridge")
			elif elapsed >= float(mission.seconds):
				_finish("win", "survived")
			return
		"disarm":
			if not ours:
				_finish("loss", "own_bridge")
			elif not theirs:
				_finish("loss", "protected_bridge")
			elif _choose_target(enemy, CombatSystems.WEAPON_IDS) < 0:
				_finish("win", "disarmed")
			elif projectiles.is_empty() and _choose_target(player, CombatSystems.WEAPON_IDS) < 0:
				_finish("loss", "own_weapons")
			elif _tick - _last_hit >= STALEMATE_TICKS:
				_finish("draw", "stalemate")
			return
	if not ours or not theirs:
		if ours:
			_finish("win", "enemy_bridge")
		elif theirs:
			_finish("loss", "own_bridge")
		else:
			_finish("draw", "mutual_bridge")
	elif projectiles.is_empty() and _choose_target(player, CombatSystems.WEAPON_IDS) < 0 and _choose_target(enemy, CombatSystems.WEAPON_IDS) < 0:
		_finish("draw", "mutual_weapons")
	elif _tick - _last_hit >= STALEMATE_TICKS:
		_finish("draw", "stalemate")


func _finish(outcome: String, reason: String) -> void:
	result = outcome
	outcome_reason = reason


func _player_autopilot_orders() -> Vector3:
	if player_command == "salvage" and not asteroids.is_empty():
		var best_pos := Vector2(enemy.position)
		var best_d := INF
		for ast in asteroids:
			if float(ast.hp) <= 0.0:
				continue
			var d := Vector2(player.position).distance_to(Vector2(ast.pos))
			if d < best_d:
				best_d = d
				best_pos = Vector2(ast.pos)
		var dummy := {"position": best_pos}
		return Flight.ai_orders(player, dummy, elapsed, "pursuit")
	var aim_offset := CombatSystems.best_attack_rotation(player) if player_command in ["attack", "standoff"] else 0.0
	return Flight.ai_orders(player, enemy, elapsed, player_command, aim_offset)


func _record(kind: String, side: String, uid: int, target: int) -> void:
	events.append({"time": elapsed, "kind": kind, "side": side, "uid": uid, "target_uid": target})
	if events.size() > 128:
		events.pop_front()
