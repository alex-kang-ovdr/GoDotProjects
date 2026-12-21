extends RefCounted

## Fallback parameter object mirroring OVERDARE Sandbox Master-Mono FLuaBallSimParams
## when running without the built-in native `modules/ball_simulator` engine module.
## Game scripts tune physics quantities exclusively through this parameter object.
## Units at script API boundary:
## - initial_speed, min_speed_for_magnus, max_speed_for_magnus: km/h
## - initial_spin_speed, min_spin_for_magnus: RPM
## - mass: kg
## - base_gravity, min_falloff_gravity: cm/s^2
## - gravity_falloff_start_height, gravity_falloff_end_height: cm
## - initial_position: Godot world meters (m)

var simsteps: int = 120
var steps_per_second: int = 60
var mass: float = 0.046
var inertia_scale: float = 1.0

var initial_position: Vector3 = Vector3.ZERO
var initial_rotation: Quaternion = Quaternion.IDENTITY
var initial_speed: float = 60.0
var initial_direction: Vector3 = Vector3(0.0, 0.0, -1.0)
var initial_spin_speed: float = 0.0
var initial_spin_axis: Vector3 = Vector3(1.0, 0.0, 0.0)
var forward_space_spin_axis: bool = true

var base_gravity: float = 980.0
var enable_gravity_falloff: bool = false
var min_falloff_gravity: float = 200.0
var gravity_falloff_start_height: float = 200.0
var gravity_falloff_end_height: float = 1000.0

var damping_linear: float = 0.012
var damping_angular: float = 0.05
var restitution: float = 0.68
var friction: float = 0.25
var rolling_friction: float = 0.1
var spin_magnus_weight: float = 0.005
var min_spin_for_magnus: float = 95.49297
var min_speed_for_magnus: float = 36.0
var max_speed_for_magnus: float = 108.0


func duplicate_params():
	var copy = get_script().new()
	copy.simsteps = simsteps
	copy.steps_per_second = steps_per_second
	copy.mass = mass
	copy.inertia_scale = inertia_scale
	copy.initial_position = initial_position
	copy.initial_rotation = initial_rotation
	copy.initial_speed = initial_speed
	copy.initial_direction = initial_direction
	copy.initial_spin_speed = initial_spin_speed
	copy.initial_spin_axis = initial_spin_axis
	copy.forward_space_spin_axis = forward_space_spin_axis
	copy.base_gravity = base_gravity
	copy.enable_gravity_falloff = enable_gravity_falloff
	copy.min_falloff_gravity = min_falloff_gravity
	copy.gravity_falloff_start_height = gravity_falloff_start_height
	copy.gravity_falloff_end_height = gravity_falloff_end_height
	copy.damping_linear = damping_linear
	copy.damping_angular = damping_angular
	copy.restitution = restitution
	copy.friction = friction
	copy.rolling_friction = rolling_friction
	copy.spin_magnus_weight = spin_magnus_weight
	copy.min_spin_for_magnus = min_spin_for_magnus
	copy.min_speed_for_magnus = min_speed_for_magnus
	copy.max_speed_for_magnus = max_speed_for_magnus
	return copy
