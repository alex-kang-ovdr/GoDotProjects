extends Node3D

## Godot game-side fallback API mirroring OVERDARE Sandbox Master-Mono ALuaSimulationBall
## for stock Godot builds that do not include the built-in native `modules/ball_simulator` module.
## Pure thin facade over native BallSimulatorComponent3D (Desktop GDExtension)
## and BallSimulatorWasm (WebAssembly). Contains ZERO physics math and ZERO game-specific rules.

const EXTENSION_PATH := "res://addons/ball_simulator/ball_simulator.gdextension"
const _BallSimParams = preload("res://addons/ball_simulator/ball_sim_params.gd")
const _BallSnapshot = preload("res://addons/ball_simulator/ball_snapshot.gd")
const _BallBounce = preload("res://addons/ball_simulator/ball_bounce.gd")
const _BallSimTargetResult = preload("res://addons/ball_simulator/ball_sim_target_result.gd")
const KMH_TO_CMS := 100000.0 / 3600.0
const CMS_TO_KMH := 3600.0 / 100000.0
const RPM_TO_RAD := 0.1047197551
const RAD_TO_RPM := 9.54929659

const STATE_STOPPED := "Stopped"
const STATE_SIMULATED := "Simulated"
const STATE_PLAYING := "Playing"
const STATE_PAUSED := "Paused"

# Core tuning properties matching ALuaSimulationBall
var ball_radius: float = 50.0 # cm
var target_radius: float = 10.0 # cm
var slomo_factor: float = 1.0
var collision_mask: int = 0xffffffff
var use_physics_world: bool = true

# Advanced BallSimulatorComponent tuning properties matching Master-Mono defaults
var after_bounce_angular_multiply: float = 0.95
var before_bounce_angular_retention: float = 0.99
var max_allowed_impulse: float = 1000.0
var enable_particle_solver: bool = false
var solve_multi_plane_hit: bool = false
var initial_overlap_threshold: float = 0.2
var skip_sub_step_when_start_penetrating: bool = false
var max_penetration_recovery_distance: float = 2.5
var hit_penetration_threshold_ratio: float = 0.01
var max_allowed_penetration_ratio: float = 0.5
var enable_penetration_recovery: bool = true
var penetration_recovery_ratio: float = 0.3
var detect_bounce_threshold: float = 10.0
var max_sub_steps: int = 5
var same_surface_normal_degree: float = 15.0
var enable_micro_bounce_removal: bool = true
var enable_micro_restitution_removal: bool = true
var micro_restitution_ratio: float = 1.2
var use_resting_contact_to_sleep: bool = true
var paused_when_sleeping: bool = true
var resting_to_sleeping_frame_threshold: int = 30
var resting_movement_epsilon: float = 0.1
var resting_spin_speed_threshold: float = 1.909859 # RPM
var yaw_spin_friction_coeff: float = 0.02
var spin_hook_friction_coeff: float = 0.02
var max_allowed_speed: float = 10000.0
var max_allowed_snapshots: int = 1800

var editor_ball_sim_params: _BallSimParams = _BallSimParams.new()
var playback_time: float = 0.0
var ball_state: String = STATE_STOPPED
var ball_cframe: Transform3D = Transform3D.IDENTITY

var _component: Variant = null
var _wasm: Variant = null
var _cached_snapshots: Array[_BallSnapshot] = []
var _cached_bounces: Array[_BallBounce] = []
var _collider_node_by_id: Dictionary = {}


static func is_backend_available() -> bool:
	if OS.has_feature("web"):
		var bridge = JavaScriptBridge.get_interface("BallSimulatorWasm")
		return bridge != null and bool(bridge.ready)
	if ClassDB.class_exists(&"BallSimulatorComponent3D"):
		return true
	if OS.get_name() == "Windows" and FileAccess.file_exists(EXTENSION_PATH):
		return GDExtensionManager.load_extension(EXTENSION_PATH) == GDExtensionManager.LOAD_STATUS_OK
	return false


func _ready() -> void:
	_ensure_backend()


func _ensure_backend() -> bool:
	if OS.has_feature("web"):
		_wasm = JavaScriptBridge.get_interface("BallSimulatorWasm")
		return _wasm != null and bool(_wasm.ready)
	if _component != null:
		return true
	if not ClassDB.class_exists(&"BallSimulatorComponent3D"):
		if OS.get_name() == "Windows" and FileAccess.file_exists(EXTENSION_PATH):
			GDExtensionManager.load_extension(EXTENSION_PATH)
	if ClassDB.class_exists(&"BallSimulatorComponent3D"):
		_component = ClassDB.instantiate(&"BallSimulatorComponent3D")
		add_child(_component)
		_component.set_use_physics_world(use_physics_world)
		return true
	return false


func has_native_backend() -> bool:
	return _ensure_backend()


func get_backend_name() -> String:
	if OS.has_feature("web"):
		return "BallSimulatorWasm" if _ensure_backend() else "Unavailable"
	return "BallSimulatorComponent3D" if _ensure_backend() else "Unavailable"


static func _node_world_transform(node: Node3D) -> Transform3D:
	if node.is_inside_tree():
		return node.global_transform
	var xform := node.transform
	var p := node.get_parent()
	while p is Node3D:
		xform = (p as Node3D).transform * xform
		p = p.get_parent()
	return xform


## Observer-only scan of StaticBody3D BoxShape3D / WorldBoundaryShape3D colliders in a scene root.
## Required on Web (Wasm primitive world) and optional on Desktop when simulating before a physics flush.
func sync_scene_colliders(scene_root: Node) -> int:
	if not _ensure_backend() or scene_root == null:
		return 0
	_collider_node_by_id.clear()
	if OS.has_feature("web"):
		_wasm.resetWorld()
	else:
		_component.clear_primitive_colliders()

	var added := 0
	var next_web_handle := 1
	var stack: Array[Node] = [scene_root]
	while not stack.is_empty():
		var node: Node = stack.pop_back()
		for child in node.get_children():
			stack.push_back(child)
		if node is StaticBody3D:
			var body := node as StaticBody3D
			var cid := body.get_instance_id()
			var web_handle := next_web_handle
			next_web_handle += 1
			_collider_node_by_id[web_handle] = body
			_collider_node_by_id[cid] = body
			var phys_mat: PhysicsMaterial = body.physics_material_override
			var has_mat := phys_mat != null
			var rest := phys_mat.bounce if has_mat else 0.0
			var fric := phys_mat.friction if has_mat else 0.0
			for child in body.get_children():
				if not (child is CollisionShape3D):
					continue
				var cs := child as CollisionShape3D
				if cs.disabled or cs.shape == null:
					continue
				var xform := _node_world_transform(cs)
				if cs.shape is WorldBoundaryShape3D:
					var plane: Plane = (cs.shape as WorldBoundaryShape3D).plane
					var normal := (xform.basis * plane.normal).normalized()
					var point := xform * (plane.normal * plane.d)
					if OS.has_feature("web"):
						_wasm.addPlane(web_handle, 0, body.collision_layer, point.x, point.y, point.z, normal.x, normal.y, normal.z, has_mat, rest, fric)
					else:
						_component.add_plane_collider(cid, body.collision_layer, point, normal, has_mat, rest, fric)
					added += 1
				elif cs.shape is BoxShape3D:
					var half_ext: Vector3 = (cs.shape as BoxShape3D).size * 0.5
					var scale := xform.basis.get_scale()
					var scaled_half := Vector3(half_ext.x * scale.x, half_ext.y * scale.y, half_ext.z * scale.z)
					var ortho := xform.basis.orthonormalized()
					if OS.has_feature("web"):
						var ax := ortho.x
						var ay := ortho.y
						var az := ortho.z
						var o := xform.origin
						_wasm.addBox(web_handle, 0, body.collision_layer, o.x, o.y, o.z, ax.x, ax.y, ax.z, ay.x, ay.y, ay.z, az.x, az.y, az.z, scaled_half.x, scaled_half.y, scaled_half.z, has_mat, rest, fric)
					else:
						_component.add_box_collider(cid, body.collision_layer, Transform3D(ortho, xform.origin), scaled_half, has_mat, rest, fric)
					added += 1
	return added


func get_collider_node(collider_id: int) -> Node:
	return _collider_node_by_id.get(collider_id, null)


func _build_component_config(params: _BallSimParams) -> Dictionary:
	var min_speed_cms := params.min_speed_for_magnus * KMH_TO_CMS
	var max_speed_cms := maxf(params.max_speed_for_magnus * KMH_TO_CMS, min_speed_cms + 0.0001)
	return {
		"min_speed": 1.0,
		"spin_magnus_weight": params.spin_magnus_weight,
		"min_spin_for_magnus": params.min_spin_for_magnus * RPM_TO_RAD,
		"min_speed_for_magnus": min_speed_cms,
		"max_speed_for_magnus": max_speed_cms,
		"linear_damping": params.damping_linear,
		"angular_damping": params.damping_angular,
		"rolling_friction_coeff": params.rolling_friction,
		"yaw_spin_friction_coeff": yaw_spin_friction_coeff,
		"spin_hook_friction_coeff": spin_hook_friction_coeff,
		"bounced_spin_multiplier": 0.9,
		"default_restitution": params.restitution,
		"default_friction": params.friction,
		"inertia_tensor_scale": Vector3(params.inertia_scale, params.inertia_scale, params.inertia_scale),
		"after_bounce_angular_multiply": after_bounce_angular_multiply,
		"before_bounce_angular_retention": before_bounce_angular_retention,
		"max_allowed_impulse": max_allowed_impulse,
		"enable_particle_solver": enable_particle_solver,
		"solve_multi_plane_hit": solve_multi_plane_hit,
		"initial_overlap_threshold": initial_overlap_threshold,
		"skip_sub_step_when_start_penetrating": skip_sub_step_when_start_penetrating,
		"max_penetration_recovery_distance": max_penetration_recovery_distance,
		"hit_penetration_threshold_ratio": hit_penetration_threshold_ratio,
		"max_allowed_penetration_ratio": max_allowed_penetration_ratio,
		"enable_penetration_recovery": enable_penetration_recovery,
		"penetration_recovery_ratio": penetration_recovery_ratio,
		"detect_bounce_threshold": detect_bounce_threshold,
		"max_sub_steps": max_sub_steps,
		"same_surface_normal_threshold": cos(deg_to_rad(clampf(same_surface_normal_degree, 0.0, 60.0))),
		"enable_micro_bounce_removal": enable_micro_bounce_removal,
		"enable_micro_restitution_removal": enable_micro_restitution_removal,
		"micro_restitution_ratio": micro_restitution_ratio,
		"use_resting_contact_to_sleep": use_resting_contact_to_sleep,
		"resting_to_sleeping_frame_threshold": resting_to_sleeping_frame_threshold,
		"resting_movement_epsilon": resting_movement_epsilon,
		"resting_angular_velocity_threshold": resting_spin_speed_threshold * RPM_TO_RAD,
		"max_allowed_speed": max_allowed_speed,
		"max_allowed_snapshots": max_allowed_snapshots,
		"base_gravity": params.base_gravity,
		"enable_gravity_falloff": params.enable_gravity_falloff,
		"min_falloff_gravity": params.min_falloff_gravity,
		"gravity_falloff_start_height": params.gravity_falloff_start_height,
		"gravity_falloff_end_height": params.gravity_falloff_end_height,
		"collision_mask": collision_mask,
	}


func _apply_settings_to_backend(params: _BallSimParams) -> void:
	var cfg := _build_component_config(params)
	if OS.has_feature("web"):
		var s: Vector3 = cfg["inertia_tensor_scale"]
		var packed := [
			cfg["min_speed"], cfg["spin_magnus_weight"], cfg["min_spin_for_magnus"],
			cfg["min_speed_for_magnus"], cfg["max_speed_for_magnus"],
			cfg["linear_damping"], cfg["angular_damping"], cfg["rolling_friction_coeff"],
			cfg["yaw_spin_friction_coeff"], cfg["spin_hook_friction_coeff"],
			cfg["bounced_spin_multiplier"], cfg["default_restitution"], cfg["default_friction"],
			s.x, s.y, s.z,
			cfg["after_bounce_angular_multiply"], cfg["before_bounce_angular_retention"],
			cfg["max_allowed_impulse"], 1.0 if cfg["enable_particle_solver"] else 0.0,
			1.0 if cfg["solve_multi_plane_hit"] else 0.0, cfg["max_penetration_recovery_distance"],
			cfg["hit_penetration_threshold_ratio"], cfg["max_allowed_penetration_ratio"],
			1.0 if cfg["enable_penetration_recovery"] else 0.0, cfg["penetration_recovery_ratio"],
			cfg["detect_bounce_threshold"], float(cfg["max_sub_steps"]),
			cfg["same_surface_normal_threshold"],
			1.0 if cfg["enable_micro_bounce_removal"] else 0.0,
			1.0 if cfg["enable_micro_restitution_removal"] else 0.0,
			cfg["micro_restitution_ratio"],
			1.0 if cfg["use_resting_contact_to_sleep"] else 0.0,
			float(cfg["resting_to_sleeping_frame_threshold"]),
			cfg["resting_movement_epsilon"], cfg["resting_angular_velocity_threshold"],
			cfg["max_allowed_speed"], float(cfg["max_allowed_snapshots"]),
			cfg["base_gravity"], 1.0 if cfg["enable_gravity_falloff"] else 0.0,
			cfg["min_falloff_gravity"], cfg["gravity_falloff_start_height"],
			cfg["gravity_falloff_end_height"], float(cfg["collision_mask"]),
		]
		_wasm.applyConfigJson(JSON.stringify(packed))
	else:
		_component.set_use_physics_world(use_physics_world)
		_component.apply_config(cfg)


func simulate(params: _BallSimParams, auto_play: bool = true) -> bool:
	if not _ensure_backend() or params == null:
		return false
	editor_ball_sim_params = params.duplicate_params()
	playback_time = 0.0
	_apply_settings_to_backend(editor_ball_sim_params)

	var dt := (1.0 / float(params.steps_per_second)) if params.steps_per_second > 0 else (1.0 / 60.0)
	var dir := params.initial_direction.normalized() if params.initial_direction.length_squared() > 0.000001 else Vector3(0.0, 0.0, -1.0)
	var ok := false
	if OS.has_feature("web"):
		var packed := [
			params.mass, ball_radius,
			params.initial_position.x, params.initial_position.y, params.initial_position.z,
			params.initial_rotation.x, params.initial_rotation.y, params.initial_rotation.z, params.initial_rotation.w,
			dir.x, dir.y, dir.z, params.initial_speed * KMH_TO_CMS,
			params.initial_spin_axis.x, params.initial_spin_axis.y, params.initial_spin_axis.z,
			1.0 if params.forward_space_spin_axis else 0.0,
			params.initial_spin_speed * RPM_TO_RAD,
			float(params.simsteps), dt, float(collision_mask),
		]
		ok = int(_wasm.simulateJson(JSON.stringify(packed))) > 0
	else:
		var res: Dictionary = _component.simulate_ball_physics({
			"ball_mass": params.mass,
			"ball_radius_cm": ball_radius,
			"initial_position_m": params.initial_position,
			"initial_rotation": params.initial_rotation,
			"initial_direction": dir,
			"init_speed_cms": params.initial_speed * KMH_TO_CMS,
			"initial_spin_axis": params.initial_spin_axis,
			"forward_space_spin_axis": params.forward_space_spin_axis,
			"init_spin_speed_rad_sec": params.initial_spin_speed * RPM_TO_RAD,
			"simulation_steps": params.simsteps,
			"step_interval": dt,
			"collision_mask": collision_mask,
		})
		ok = bool(res.get("succeeded", false))

	if not ok:
		ball_state = STATE_STOPPED
		_cached_snapshots.clear()
		_cached_bounces.clear()
		return false

	_refresh_caches()
	ball_state = STATE_PLAYING if auto_play else STATE_SIMULATED
	_sync_transform(0.0)
	return true


func simulate_to_target(
	params: _BallSimParams,
	target_position: Vector3,
	use_desired_speed: bool = false,
	auto_play: bool = true,
	use_desired_pitch: bool = false,
	desired_pitch_deg: float = 0.0
) -> _BallSimTargetResult:
	var out := _BallSimTargetResult.new()
	if not _ensure_backend() or params == null:
		return out
	_apply_settings_to_backend(params)
	var solved := _solve_best_velocity(
		params.initial_position,
		target_position,
		target_radius,
		params.initial_spin_axis,
		params.initial_spin_speed,
		params.forward_space_spin_axis,
		params.initial_speed,
		use_desired_speed,
		desired_pitch_deg,
		use_desired_pitch,
		params.simsteps,
		32)
	out.solved = solved.solved
	out.actual_speed = solved.actual_speed
	out.direction = solved.direction
	out.target_reached_time = solved.target_reached_time

	var launch_params: _BallSimParams = params.duplicate_params()
	launch_params.initial_direction = solved.direction
	launch_params.initial_speed = solved.actual_speed
	simulate(launch_params, auto_play)
	return out


func get_best_velocity_to_target_at_time(
	in_playback_time: float,
	target_position: Vector3,
	desired_speed_kmh: float,
	spin_axis: Vector3,
	spin_speed_rpm: float,
	step_count: int = 120,
	in_target_radius_cm: float = 0.0,
	max_sample_count: int = 32,
	use_desired_pitch_angle: bool = false,
	desired_pitch_angle_deg: float = 0.0
) -> Vector3:
	if not _ensure_backend():
		return Vector3.ZERO
	_apply_settings_to_backend(editor_ball_sim_params)
	var start_pos := get_cframe_at_time(in_playback_time).origin if not _cached_snapshots.is_empty() else (global_position if is_inside_tree() else position)
	var res := _solve_best_velocity(
		start_pos, target_position, in_target_radius_cm,
		spin_axis, spin_speed_rpm, editor_ball_sim_params.forward_space_spin_axis,
		desired_speed_kmh, desired_speed_kmh > 0.0,
		desired_pitch_angle_deg, use_desired_pitch_angle,
		step_count, max_sample_count)
	return res.direction * res.actual_speed


func _solve_best_velocity(
	start_pos_m: Vector3,
	target_pos_m: Vector3,
	in_target_radius_cm: float,
	spin_axis: Vector3,
	spin_speed_rpm: float,
	forward_space: bool,
	desired_speed_kmh: float,
	use_desired_speed: bool,
	desired_pitch_deg: float,
	use_desired_pitch: bool,
	step_count: int,
	max_samples: int
) -> _BallSimTargetResult:
	var out := _BallSimTargetResult.new()
	if OS.has_feature("web"):
		var packed := [
			start_pos_m.x, start_pos_m.y, start_pos_m.z,
			target_pos_m.x, target_pos_m.y, target_pos_m.z,
			in_target_radius_cm, ball_radius,
			spin_axis.x, spin_axis.y, spin_axis.z,
			spin_speed_rpm * RPM_TO_RAD,
			1.0 if forward_space else 0.0,
			desired_speed_kmh * KMH_TO_CMS,
			1.0 if use_desired_speed else 0.0,
			desired_pitch_deg,
			1.0 if use_desired_pitch else 0.0,
			float(step_count), float(max_samples), 0.0,
		]
		var res_arr: Array = JSON.parse_string(str(_wasm.solveBestVelocityJson(JSON.stringify(packed))))
		if res_arr.size() >= 6:
			out.solved = float(res_arr[0]) > 0.5
			out.direction = Vector3(float(res_arr[1]), float(res_arr[2]), float(res_arr[3]))
			out.actual_speed = float(res_arr[4]) * CMS_TO_KMH
			out.target_reached_time = float(res_arr[5])
	else:
		var res: Dictionary = _component.solve_best_velocity_to_target({
			"current_position_m": start_pos_m,
			"target_position_m": target_pos_m,
			"target_radius_cm": in_target_radius_cm,
			"ball_radius_cm": ball_radius,
			"spin_axis": spin_axis,
			"spin_speed_rad_sec": spin_speed_rpm * RPM_TO_RAD,
			"forward_space_spin_axis": forward_space,
			"desired_speed_cms": desired_speed_kmh * KMH_TO_CMS,
			"use_desired_speed": use_desired_speed,
			"desired_pitch_angle_deg": desired_pitch_deg,
			"use_desired_pitch_angle": use_desired_pitch,
			"step_count": step_count,
			"max_sample_count": max_samples,
		})
		out.solved = bool(res.get("solved", false))
		out.direction = res.get("direction", Vector3(0.0, 0.0, -1.0))
		out.actual_speed = float(res.get("actual_speed_cms", 0.0)) * CMS_TO_KMH
		out.target_reached_time = float(res.get("time_to_target", 0.0))
	return out


func re_simulate_at_time(
	in_playback_time: float,
	direction: Vector3,
	speed_kmh: float,
	spin_axis: Vector3,
	spin_speed_rpm: float,
	step_count: int = 10
) -> bool:
	if not _ensure_backend():
		return false
	_apply_settings_to_backend(editor_ball_sim_params)
	var dir := direction.normalized() if direction.length_squared() > 0.000001 else Vector3(0.0, 0.0, -1.0)
	var ok := false
	if OS.has_feature("web"):
		var packed := [
			in_playback_time, dir.x, dir.y, dir.z,
			speed_kmh * KMH_TO_CMS,
			spin_axis.x, spin_axis.y, spin_axis.z,
			spin_speed_rpm * RPM_TO_RAD,
			float(step_count), 0.0,
			1.0 if editor_ball_sim_params.forward_space_spin_axis else 0.0,
		]
		ok = int(_wasm.resimulateJson(JSON.stringify(packed))) > 0
	else:
		ok = bool(_component.re_simulate_at_time({
			"playback_time": in_playback_time,
			"direction": dir,
			"speed_cms": speed_kmh * KMH_TO_CMS,
			"spin_axis": spin_axis,
			"spin_speed_rad_sec": spin_speed_rpm * RPM_TO_RAD,
			"step_count": step_count,
			"use_dynamic_collision": false,
			"forward_space_spin_axis": editor_ball_sim_params.forward_space_spin_axis,
		}))
	if ok:
		_refresh_caches()
	return ok


func re_simulate_with_delay(delay_seconds: float, direction: Vector3, speed_kmh: float, spin_axis: Vector3, spin_speed_rpm: float, step_count: int = 10) -> bool:
	return re_simulate_at_time(playback_time + maxf(0.0, delay_seconds), direction, speed_kmh, spin_axis, spin_speed_rpm, step_count)


func re_simulate_spin_to_target_with_delay(
	delay_seconds: float,
	target_position: Vector3,
	desired_speed_kmh: float,
	spin_axis: Vector3,
	spin_speed_rpm: float,
	step_count: int = 10,
	use_desired_speed: bool = false
) -> _BallSimTargetResult:
	var resim_time := playback_time + maxf(0.0, delay_seconds)
	var pos := get_cframe_at_time(resim_time).origin
	var solved := _solve_best_velocity(
		pos, target_position, target_radius,
		spin_axis, spin_speed_rpm, editor_ball_sim_params.forward_space_spin_axis,
		desired_speed_kmh, use_desired_speed, 0.0, false, step_count, 24)
	re_simulate_at_time(resim_time, solved.direction, solved.actual_speed, spin_axis, spin_speed_rpm, step_count)
	return solved


func re_simulate_to_target_with_delay(
	delay_seconds: float,
	target_position: Vector3,
	desired_speed_kmh: float,
	step_count: int = 10,
	use_desired_speed: bool = false
) -> _BallSimTargetResult:
	var resim_time := playback_time + maxf(0.0, delay_seconds)
	var ang_rad := get_angular_velocity_at_time(resim_time)
	var spin_rpm := ang_rad.length() * RAD_TO_RPM
	var spin_axis := ang_rad.normalized() if ang_rad.length_squared() > 0.000001 else Vector3.ZERO
	return re_simulate_spin_to_target_with_delay(delay_seconds, target_position, desired_speed_kmh, spin_axis, spin_rpm, step_count, use_desired_speed)


func continue_simulation(step_count: int) -> bool:
	if not _ensure_backend():
		return false
	var ok := false
	if OS.has_feature("web"):
		ok = int(_wasm.continueSim(step_count)) > 0
	else:
		ok = bool(_component.continue_simulation(step_count, false))
	if ok:
		_refresh_caches()
	return ok


func play(reset_playback_time: bool = false) -> void:
	if _cached_snapshots.is_empty():
		return
	if reset_playback_time:
		playback_time = _cached_snapshots[0].playback_time
	ball_state = STATE_PLAYING
	_sync_transform(playback_time)


func pause() -> void:
	if ball_state == STATE_PLAYING:
		ball_state = STATE_PAUSED


func stop(reset_ball_cframe: bool = true) -> void:
	ball_state = STATE_STOPPED
	playback_time = 0.0
	if reset_ball_cframe:
		ball_cframe = global_transform if is_inside_tree() else transform


func advance_playback(delta_s: float) -> void:
	if ball_state != STATE_PLAYING or _cached_snapshots.is_empty():
		return
	var end_t := get_playback_end_time()
	playback_time = minf(playback_time + delta_s * maxf(slomo_factor, 0.001), end_t)
	_sync_transform(playback_time)
	if paused_when_sleeping and is_sleeping():
		pause()


func set_playback_time(in_playback_time: float) -> void:
	if _cached_snapshots.is_empty():
		return
	playback_time = clampf(in_playback_time, _cached_snapshots[0].playback_time, get_playback_end_time())
	_sync_transform(playback_time)


func get_playback_time() -> float:
	return playback_time


func get_playback_end_time() -> float:
	if _cached_snapshots.is_empty():
		return 0.0
	return _cached_snapshots[_cached_snapshots.size() - 1].playback_time


func get_ball_state() -> String:
	return ball_state


func is_sleeping() -> bool:
	var prev := get_prev_snapshot()
	if prev == null:
		return false
	return prev.resting_frame_count >= resting_to_sleeping_frame_threshold


func get_cframe_at_time(t: float) -> Transform3D:
	var props := _query_properties_at_time(t)
	if not bool(props.get("valid", false)):
		return ball_cframe
	return Transform3D(Basis(props["rotation"]), props["position_m"])


func get_speed_at_time(t: float) -> float:
	var props := _query_properties_at_time(t)
	if not bool(props.get("valid", false)):
		return 0.0
	return float(props["speed_cms"]) * CMS_TO_KMH


func get_linear_velocity_at_time(t: float) -> Vector3:
	var props := _query_properties_at_time(t)
	if not bool(props.get("valid", false)):
		return Vector3.ZERO
	return (props["direction"] as Vector3) * float(props["speed_cms"])


func get_angular_velocity_at_time(t: float) -> Vector3:
	var props := _query_properties_at_time(t)
	if not bool(props.get("valid", false)):
		return Vector3.ZERO
	return props["angular_velocity_rad_sec"]


func get_spin_speed_at_time(t: float) -> float:
	return get_angular_velocity_at_time(t).length() * RAD_TO_RPM


func get_current_playback_position() -> Vector3:
	return get_cframe_at_time(playback_time).origin


func get_current_snapshot_index() -> int:
	var prev := get_prev_snapshot()
	return prev.snapshot_index if prev != null else -1


func get_prev_snapshot() -> _BallSnapshot:
	if _cached_snapshots.is_empty():
		return null
	var step := (1.0 / float(editor_ball_sim_params.steps_per_second)) if editor_ball_sim_params.steps_per_second > 0 else (1.0 / 60.0)
	var idx := clampi(int(floor((playback_time - _cached_snapshots[0].playback_time) / step)), 0, _cached_snapshots.size() - 1)
	return _cached_snapshots[idx]


func get_next_snapshot() -> _BallSnapshot:
	if _cached_snapshots.is_empty():
		return null
	var step := (1.0 / float(editor_ball_sim_params.steps_per_second)) if editor_ball_sim_params.steps_per_second > 0 else (1.0 / 60.0)
	var idx := clampi(int(floor((playback_time - _cached_snapshots[0].playback_time) / step)) + 1, 0, _cached_snapshots.size() - 1)
	return _cached_snapshots[idx]


func get_ball_snapshots() -> Array[_BallSnapshot]:
	return _cached_snapshots


func get_all_bounces() -> Array[_BallBounce]:
	return _cached_bounces


func is_valid_bounce_index(index: int) -> bool:
	return index >= 0 and index < _cached_bounces.size()


func get_ball_bounce_by_index(index: int) -> _BallBounce:
	if not is_valid_bounce_index(index):
		return _BallBounce.new()
	return _cached_bounces[index]


func find_next_ball_bounce(bounce_hit_only: bool = true) -> _BallBounce:
	for b in _cached_bounces:
		if bounce_hit_only and not b.is_bounced_hit:
			continue
		if b.bounced_time >= playback_time:
			return b
	return _BallBounce.new()


func get_remained_time_for_next_bounce() -> float:
	var b := find_next_ball_bounce(true)
	if not b.valid:
		return -1.0
	return maxf(0.0, b.bounced_time - playback_time)


func get_editor_ball_sim_params() -> _BallSimParams:
	return editor_ball_sim_params.duplicate_params()


func _sync_transform(t: float) -> void:
	ball_cframe = get_cframe_at_time(t)


func _query_properties_at_time(t: float) -> Dictionary:
	if not _ensure_backend():
		return {"valid": false}
	if OS.has_feature("web"):
		var arr: Array = JSON.parse_string(str(_wasm.getPropertiesAtTimeJson(t)))
		if arr.size() < 14:
			return {"valid": false}
		return {
			"valid": true,
			"position_m": Vector3(float(arr[0]), float(arr[1]), float(arr[2])),
			"rotation": Quaternion(float(arr[3]), float(arr[4]), float(arr[5]), float(arr[6])),
			"direction": Vector3(float(arr[7]), float(arr[8]), float(arr[9])),
			"speed_cms": float(arr[10]),
			"angular_velocity_rad_sec": Vector3(float(arr[11]), float(arr[12]), float(arr[13])),
		}
	return _component.get_ball_properties_at_time(t)


func _refresh_caches() -> void:
	_cached_snapshots.clear()
	_cached_bounces.clear()
	if OS.has_feature("web"):
		var s_bytes := JavaScriptBridge.js_buffer_to_packed_byte_array(_wasm.readSnapshotsBytes())
		var s_floats := s_bytes.to_float32_array()
		var s_stride := 18
		for i in range(0, s_floats.size(), s_stride):
			if i + s_stride > s_floats.size():
				break
			var snap := _BallSnapshot.new()
			snap.snapshot_index = int(round(s_floats[i]))
			snap.playback_time = s_floats[i + 1]
			snap.position = Vector3(s_floats[i + 2], s_floats[i + 3], s_floats[i + 4])
			snap.rotation = Quaternion(s_floats[i + 5], s_floats[i + 6], s_floats[i + 7], s_floats[i + 8])
			snap.direction = Vector3(s_floats[i + 9], s_floats[i + 10], s_floats[i + 11])
			snap.speed = s_floats[i + 12] * CMS_TO_KMH
			snap.spin_axis = Vector3(s_floats[i + 13], s_floats[i + 14], s_floats[i + 15])
			snap.spin_speed = s_floats[i + 16] * RAD_TO_RPM
			var packed_hr := int(round(s_floats[i + 17]))
			snap.hit_count = packed_hr % 1000
			snap.resting_frame_count = packed_hr / 1000
			_cached_snapshots.append(snap)

		var b_bytes := JavaScriptBridge.js_buffer_to_packed_byte_array(_wasm.readBouncesBytes())
		var b_floats := b_bytes.to_float32_array()
		var b_stride := 24
		for i in range(0, b_floats.size(), b_stride):
			if i + b_stride > b_floats.size():
				break
			var b := _BallBounce.new()
			b.valid = true
			b.snapshot_index = int(round(b_floats[i]))
			b.bounced_time = b_floats[i + 1]
			b.time_to_after_hit = b_floats[i + 2]
			b.remaining_delta_time = b_floats[i + 3]
			b.bounced_position = Vector3(b_floats[i + 4], b_floats[i + 5], b_floats[i + 6])
			b.impact_point = Vector3(b_floats[i + 7], b_floats[i + 8], b_floats[i + 9])
			b.impact_normal = Vector3(b_floats[i + 10], b_floats[i + 11], b_floats[i + 12])
			b.direction = Vector3(b_floats[i + 13], b_floats[i + 14], b_floats[i + 15])
			b.speed = b_floats[i + 16] * CMS_TO_KMH
			b.bounced_direction = Vector3(b_floats[i + 17], b_floats[i + 18], b_floats[i + 19])
			b.bounced_speed = b_floats[i + 20] * CMS_TO_KMH
			b.bounced_spin = b_floats[i + 21] * RAD_TO_RPM
			var flags := int(round(b_floats[i + 22]))
			b.is_bounced_hit = (flags & 1) != 0
			b.is_sliding_hit = (flags & 2) != 0
			b.collider_id = int(round(b_floats[i + 23]))
			_cached_bounces.append(b)
	else:
		var raw_snaps: Array = _component.get_ball_snapshots()
		for item in raw_snaps:
			var d: Dictionary = item
			var snap := _BallSnapshot.new()
			snap.snapshot_index = int(d.get("snapshot_index", 0))
			snap.playback_time = float(d.get("playback_time", 0.0))
			snap.position = d.get("position_m", Vector3.ZERO)
			snap.rotation = d.get("rotation", Quaternion.IDENTITY)
			snap.direction = d.get("direction", Vector3.ZERO)
			snap.speed = float(d.get("speed_cms", 0.0)) * CMS_TO_KMH
			snap.spin_axis = d.get("spin_axis", Vector3.ZERO)
			snap.spin_speed = float(d.get("spin_speed_rad_sec", 0.0)) * RAD_TO_RPM
			snap.hit_count = int(d.get("hit_count", 0))
			snap.resting_frame_count = int(d.get("resting_frame_count", 0))
			_cached_snapshots.append(snap)
			for raw_b in d.get("bounces", []):
				var bd: Dictionary = raw_b
				var b := _BallBounce.new()
				b.valid = true
				b.snapshot_index = int(bd.get("snapshot_index", snap.snapshot_index))
				b.bounced_time = float(bd.get("bounced_time", 0.0))
				b.time_to_after_hit = float(bd.get("time_to_after_hit", 0.0))
				b.remaining_delta_time = float(bd.get("remaining_delta_time", 0.0))
				b.direction = bd.get("direction", Vector3.ZERO)
				b.speed = float(bd.get("speed_cms", 0.0)) * CMS_TO_KMH
				b.spin_speed = float(bd.get("spin_speed_rad_sec", 0.0)) * RAD_TO_RPM
				b.angular_velocity = (bd.get("angular_velocity_rad_sec", Vector3.ZERO) as Vector3) * RAD_TO_RPM
				b.bounced_direction = bd.get("bounced_direction", Vector3.ZERO)
				b.bounced_speed = float(bd.get("bounced_speed_cms", 0.0)) * CMS_TO_KMH
				b.bounced_spin = float(bd.get("bounced_spin_rad_sec", 0.0)) * RAD_TO_RPM
				b.bounced_angular_velocity = (bd.get("bounced_angular_velocity_rad_sec", Vector3.ZERO) as Vector3) * RAD_TO_RPM
				b.bounced_position = bd.get("bounced_position_m", Vector3.ZERO)
				b.bounced_rotation = bd.get("bounced_rotation", Quaternion.IDENTITY)
				b.start_pos = bd.get("start_pos_m", Vector3.ZERO)
				b.impact_point = bd.get("impact_point_m", Vector3.ZERO)
				b.impact_normal = bd.get("impact_normal", Vector3.ZERO)
				b.collider_id = int(bd.get("collider_id", 0))
				b.is_bounced_hit = bool(bd.get("is_bounced_hit", false))
				b.is_sliding_hit = bool(bd.get("is_sliding_hit", false))
				b.v_rel = float(bd.get("v_rel", 0.0))
				b.normal_impulse_magnitude = float(bd.get("normal_impulse_magnitude", 0.0))
				b.angular_delta_size = float(bd.get("angular_delta_size", 0.0))
				_cached_bounces.append(b)
