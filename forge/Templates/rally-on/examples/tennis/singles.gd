extends RefCounted

const Court = preload("court.gd")
const SimulationBallScript = preload("res://addons/ball_simulator/simulation_ball.gd")
const BallSimParamsScript = preload("res://addons/ball_simulator/ball_sim_params.gd")

# A(false) = OVERDARE Sandbox ApplyFrictionSolver (default)
# B(true)  = OVERDARE Sandbox ApplyParticleFrictionSolver (3D particle friction)
var use_native := false
var compare := false

const LINE = 4.115
const BASE = 11.89
const SERVICE = 6.4
const R = 0.033
const HZ = 60.0

# Tennis ball physics tuning quantities passed exclusively via BallSimParams API.
# Calibrated for legacy RallyOn gameplay compatibility (flight time, landing accuracy,
# post-bounce height, return contact timing, and court verdicts) without touching BallSimulator core.
const BALL_RADIUS_CM := 3.3
const BALL_MASS_KG := 0.058
const BASE_GRAVITY_CMS2 := 980.0
const DAMP_LINEAR_SPEED_COEFF := 0.048
const DAMP_LINEAR_MIN := 0.38
const DAMP_LINEAR_MAX := 0.98
const DAMPING_ANGULAR := 0.45
const RESTITUTION := 0.86
const FRICTION := 0.22
const ROLLING_FRICTION := 0.10
const SPIN_MAGNUS_WEIGHT := 0.00022
const MIN_SPIN_FOR_MAGNUS_RPM := 95.49297
const MIN_SPEED_FOR_MAGNUS_KMH := 36.0
const MAX_SPEED_FOR_MAGNUS_KMH := 220.0

var games := [0,0]
var points := [0,0]
var server := 0
var box := 1
var second := false
var champion := -1

var sim_ball: Node = null
var _owns_sim_ball := false
var _fallback_colliders: Node3D = null


func _notification(what: int) -> void:
	if what == NOTIFICATION_PREDELETE:
		if _owns_sim_ball and is_instance_valid(sim_ball):
			sim_ball.free()
			sim_ball = null
		if is_instance_valid(_fallback_colliders):
			_fallback_colliders.free()
			_fallback_colliders = null


static func is_simulator_available() -> bool:
	return SimulationBallScript.is_backend_available()


func attach_ball(ball: Node) -> void:
	if _owns_sim_ball and is_instance_valid(sim_ball) and sim_ball != ball:
		sim_ball.free()
	_owns_sim_ball = false
	sim_ball = ball


func _ensure_sim_ball() -> Node:
	if is_instance_valid(sim_ball):
		return sim_ball
	var b := SimulationBallScript.new()
	b.ball_radius = BALL_RADIUS_CM
	b.target_radius = 6.0
	b.use_physics_world = false
	_fallback_colliders = Court.create_colliders()
	b.sync_scene_colliders(_fallback_colliders)
	sim_ball = b
	_owns_sim_ball = true
	return sim_ball


func score(i: int) -> String:
	if points.min() >= 3:
		return "AD" if points[i] > points[1-i] else "40"
	return ["0","15","30","40"][points[i]]


func award(i: int) -> String:
	second = false
	points[i] += 1
	if points[i] >= 4 and (points[i]-points[1-i] >= 2 or points[i] >= 5):
		games[i] += 1
		points = [0,0]
		box = 1
		server = 1-server
		if games[i] == 2:
			champion = i
			return "MATCH"
		return "GAME"
	if games.min() == 1:
		server = 1-server
		if (points[0]+points[1])%2 == 0: box *= -1
	else: box *= -1
	if points.min() >= 3:
		return "DEUCE" if points[0]==points[1] else "ADVANTAGE"
	return "POINT"


func inside(p: Vector3, direction: int, serve: bool) -> bool:
	if p.z*direction <= 0 or absf(p.x)>LINE+2*R: return false
	if serve: return absf(p.z)<=SERVICE+2*R and p.x*direction*box >= -2*R
	return absf(p.z)<=BASE+2*R


func _build_tuned_params(start: Vector3, target: Vector3, ticks: int, spin_rpm: float) -> Dictionary:
	var t := maxf(float(ticks) / HZ, 0.2)
	var delta := target - start
	var avg_speed_mps := delta.length() / t
	var damp_lin := clampf(DAMP_LINEAR_SPEED_COEFF * avg_speed_mps, DAMP_LINEAR_MIN, DAMP_LINEAR_MAX)
	var g_m := BASE_GRAVITY_CMS2 * 0.01
	var e_t := (1.0 - exp(-damp_lin * t)) / damp_lin if damp_lin > 0.0001 else t
	var vx0 := delta.x / e_t
	var vz0 := delta.z / e_t
	var vy0 := ((delta.y + (g_m / damp_lin) * t) / e_t) - (g_m / damp_lin) if damp_lin > 0.0001 else (delta.y + 0.5 * g_m * t * t) / t
	var init_vel := Vector3(vx0, vy0, vz0)

	var params = BallSimParamsScript.new()
	params.simsteps = 260
	params.steps_per_second = int(HZ)
	params.mass = BALL_MASS_KG
	params.initial_position = start
	params.initial_speed = init_vel.length() * 3.6
	params.initial_direction = init_vel.normalized() if init_vel.length_squared() > 0.000001 else Vector3(0.0, 0.0, -1.0)
	params.initial_spin_axis = Vector3(-1.0, 0.0, 0.0) if spin_rpm >= 0.0 else Vector3(1.0, 0.0, 0.0)
	params.initial_spin_speed = absf(spin_rpm)
	params.forward_space_spin_axis = true
	params.base_gravity = BASE_GRAVITY_CMS2
	params.damping_linear = damp_lin
	params.damping_angular = DAMPING_ANGULAR
	params.restitution = RESTITUTION
	params.friction = FRICTION
	params.rolling_friction = ROLLING_FRICTION
	params.spin_magnus_weight = SPIN_MAGNUS_WEIGHT
	params.min_spin_for_magnus = MIN_SPIN_FOR_MAGNUS_RPM
	params.min_speed_for_magnus = MIN_SPEED_FOR_MAGNUS_KMH
	params.max_speed_for_magnus = MAX_SPEED_FOR_MAGNUS_KMH
	return {
		"params": params,
		"vel": init_vel,
		"t": t,
		"damp_lin": damp_lin,
		"g_m": g_m,
	}


func shoot(start: Vector3, target: Vector3, ticks: int, spin: float, serve: bool) -> Dictionary:
	var ball := _ensure_sim_ball()
	if ball.get_backend_name() == "Unavailable":
		compare = false
		use_native = false
		return _reference_shot(start, target, ticks, spin, serve)
	var direction := 1 if start.z < 0.0 else -1
	var setup := _build_tuned_params(start, target, ticks, spin)
	var launch_params = setup.params
	var launch_vel: Vector3 = setup.vel
	var target_t: float = setup.t
	var damp_lin: float = setup.damp_lin
	var g_m: float = setup.g_m

	ball.ball_radius = BALL_RADIUS_CM
	ball.enable_particle_solver = use_native
	ball.simulate(launch_params, false)

	# Closed-loop game-side aim calibration calling SimulationBall.simulate() strictly as a black box.
	# Preserves genuine net hits while matching legacy RallyOn landing spot and flight duration.
	for _iter in 5:
		var bounces: Array = ball.get_all_bounces()
		var hit_net := false
		var ground_bounce = null
		for b in bounces:
			var col_node: Node = ball.get_collider_node(int(b.collider_id))
			var col_name: String = String(col_node.name) if col_node != null else ""
			if col_name == Court.COLLIDER_NET or col_name == Court.COLLIDER_NET_TAPE or col_name == Court.COLLIDER_NET_POSTS:
				hit_net = true
				break
			if col_name == Court.COLLIDER_GROUND or col_name.is_empty():
				ground_bounce = b
				break
		if hit_net or ground_bounce == null:
			break
		var b_pos: Vector3 = ground_bounce.bounced_position
		var b_t: float = float(ground_bounce.bounced_time)
		var err_x := target.x - b_pos.x
		var err_z := target.z - b_pos.z
		var err_t := target_t - b_t
		if sqrt(err_x * err_x + err_z * err_z) < 0.025 and absf(err_t) < 0.012:
			break
		var t_cur := maxf(0.15, b_t)
		var e_cur := (1.0 - exp(-damp_lin * t_cur)) / damp_lin if damp_lin > 0.0001 else t_cur
		launch_vel.x += (err_x / e_cur) * 0.85
		launch_vel.z += (err_z / e_cur) * 0.85
		launch_vel.y += (g_m * 0.65) * err_t
		launch_params.initial_speed = launch_vel.length() * 3.6
		launch_params.initial_direction = launch_vel.normalized() if launch_vel.length_squared() > 0.000001 else Vector3(0.0, 0.0, -1.0)
		ball.simulate(launch_params, false)

	var result := _evaluate_tennis_rules(ball, direction, serve, launch_params.initial_speed)
	result.native = use_native

	if compare:
		ball.enable_particle_solver = not use_native
		ball.simulate(launch_params, false)
		var other := _evaluate_tennis_rules(ball, direction, serve, launch_params.initial_speed)
		ball.enable_particle_solver = use_native
		var error := 0.0
		for i in mini(result.path.size(), other.path.size()):
			error = maxf(error, result.path[i].distance_to(other.path[i]))
		result.alternate = other.path
		result.max_cm = error * 100.0
		result.land_cm = result.path[result.land].distance_to(other.path[other.land]) * 100.0 if result.land >= 0 and other.land >= 0 else -1.0
		result.same = result.result == other.result and result.land == other.land and result.contact == other.contact and result.path.size() == other.path.size()
	return result


# Evaluates tennis rules purely from SimulationBall snapshots and 3D collider bounce events.
func _evaluate_tennis_rules(ball: Node, direction: int, serve: bool, launch_speed_kmh: float) -> Dictionary:
	var snaps: Array = ball.get_ball_snapshots()
	var bounces: Array = ball.get_all_bounces()
	var path := PackedVector3Array()
	path.resize(snaps.size())
	for i in snaps.size():
		path[i] = snaps[i].position

	var out := {
		"path": path,
		"speed": roundi(launch_speed_kmh),
		"land": -1,
		"contact": -1,
		"result": "WINNER",
	}
	if path.size() < 2:
		out.result = "OUT"
		return out

	var tape := false
	var hit_net := false
	var truncate_at := path.size()

	for b in bounces:
		var snap_idx := clampi(int(b.snapshot_index), 1, path.size() - 1)
		var col_node: Node = ball.get_collider_node(int(b.collider_id))
		var col_name: String = String(col_node.name) if col_node != null else ""

		if col_name == Court.COLLIDER_NET or col_name == Court.COLLIDER_NET_POSTS:
			if out.land < 0:
				hit_net = true
				out.result = "NET"
				truncate_at = mini(snap_idx + 12, path.size())
				break
		elif col_name == Court.COLLIDER_NET_TAPE:
			if out.land < 0:
				tape = true
				# If tape deflected the ball back onto hitter's side, it is a NET fault.
				if b.bounced_direction.z * float(direction) <= 0.0:
					hit_net = true
					out.result = "NET"
					truncate_at = mini(snap_idx + 12, path.size())
					break
		elif col_name == Court.COLLIDER_GROUND or col_name.is_empty():
			if out.land < 0:
				if b.bounced_position.z * float(direction) <= 0.0:
					out.result = "NET" if (hit_net or tape) else "OUT"
					truncate_at = mini(snap_idx + 1, path.size())
					break
				out.land = snap_idx
				if not inside(b.bounced_position, direction, serve):
					out.result = "OUT"
					truncate_at = mini(snap_idx + 1, path.size())
					break
				elif serve and tape:
					out.result = "LET"
					truncate_at = mini(snap_idx + 1, path.size())
					break
			elif snap_idx > out.land + 2:
				# Second ground bounce ends the point under tennis rules.
				truncate_at = mini(snap_idx + 1, path.size())
				break

	if truncate_at < path.size():
		path.resize(maxi(truncate_at, 2))
		out.path = path

	if out.land < 0 and out.result == "WINNER":
		out.result = "NET" if (hit_net or tape) else "OUT"

	if out.land > 0 and out.result == "WINNER":
		for frame in range(out.land + 8, path.size()):
			var p := path[frame]
			var old := path[frame - 1]
			if p.y >= 0.76 or p.y <= old.y or absf(p.z) > 12.6:
				out.contact = frame
				break

	return out
# RallyOnSim.NewReferenceFlight in metres at the original fixed 60 Hz.
# Without the optional native library, aim and playback share this integrator.
class ReferenceFlight:
	var position: Vector3
	var velocity: Vector3
	var rpm: Vector3

	func _init(start: Vector3, speed: Vector3, axis: Vector3):
		position = start
		velocity = speed
		rpm = axis

	func tick():
		var drag := -velocity * velocity.length()
		velocity += (drag * 0.045 + Vector3.DOWN * 9.8) / 60.0
		if rpm.length_squared() > 10000:
			velocity += rpm.cross(drag) * (0.00001 / 60.0)
			rpm *= 0.98
		position += velocity / 60.0

	func bounce():
		var transfer := velocity.cross(Vector3.UP) * 81.6
		var slip := Vector3.UP.cross(rpm - transfer)
		velocity.y *= -1
		velocity = velocity * 0.85 - Vector3.UP * velocity.y * 0.015 + slip * 0.00232
		rpm = rpm * 0.2 + transfer

func _reference_shot(start: Vector3, target: Vector3, ticks: int, spin: float, serve: bool) -> Dictionary:
	var direction := 1 if start.z < 0 else -1
	var t := ticks / HZ
	var speed := (target - start) / t * 1.6 + Vector3.UP * 4.9 * t
	var axis := Vector3.RIGHT * direction * spin
	for iteration in 9:
		var test := ReferenceFlight.new(start, speed, axis)
		for frame in ticks: test.tick()
		speed += (target - test.position) * (1.55 / t)
	var flight := ReferenceFlight.new(start, speed, axis)
	var path := PackedVector3Array([start])
	var result := "WINNER"
	var tape := false
	var land := -1
	var contact := -1
	for frame in range(1, 260):
		var old := flight.position
		flight.tick()
		var pt := flight.position
		if old.z * direction < 0 and pt.z * direction >= 0:
			var at_net := old.lerp(pt, -old.z / (pt.z - old.z))
			var height := 0.914 + 0.156 * absf(at_net.x) / 6.325
			if at_net.y < height - R:
				result = "NET"
				path.append(at_net)
				break
			if at_net.y <= height + R:
				tape = true
				flight.velocity *= 0.82
				flight.velocity.y = 1.1
		if pt.y <= R + 0.0002 and flight.velocity.y < 0:
			pt = old.lerp(pt, clampf((old.y - R) / (old.y - pt.y), 0, 1))
			pt.y = R
			path.append(pt)
			if land >= 0: break
			land = frame
			if not inside(pt, direction, serve):
				result = "OUT"
				break
			if serve and tape:
				result = "LET"
				break
			flight.position = pt
			flight.bounce()
		else:
			path.append(pt)
			if land >= 0 and contact < 0 and frame >= land + 8 and (pt.y >= 0.76 or pt.y <= old.y or absf(pt.z) > 12.6):
				contact = frame
	return {"path":path, "land":land, "contact":contact, "speed":roundi(speed.length() * 3.6), "result":result, "native":false}
