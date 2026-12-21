extends RefCounted

## Fallback bounce object mirroring OVERDARE Sandbox Master-Mono FLuaBallBounce
## when running without the built-in native `modules/ball_simulator` engine module.
## Speeds are in km/h, spin speeds are in RPM, positions are in Godot world meters (m).

var valid: bool = false
var snapshot_index: int = -1
var bounced_time: float = 0.0
var time_to_after_hit: float = 0.0
var remaining_delta_time: float = 0.0
var direction: Vector3 = Vector3.ZERO
var speed: float = 0.0
var spin_speed: float = 0.0
var angular_velocity: Vector3 = Vector3.ZERO
var bounced_direction: Vector3 = Vector3.ZERO
var bounced_speed: float = 0.0
var bounced_spin: float = 0.0
var bounced_angular_velocity: Vector3 = Vector3.ZERO
var bounced_position: Vector3 = Vector3.ZERO
var bounced_rotation: Quaternion = Quaternion.IDENTITY
var start_pos: Vector3 = Vector3.ZERO
var impact_point: Vector3 = Vector3.ZERO
var impact_normal: Vector3 = Vector3.ZERO
var collider_id: int = 0
var is_bounced_hit: bool = false
var is_sliding_hit: bool = false
var v_rel: float = 0.0
var normal_impulse_magnitude: float = 0.0
var angular_delta_size: float = 0.0


func get_cframe() -> Transform3D:
	return Transform3D(Basis(bounced_rotation), bounced_position)
