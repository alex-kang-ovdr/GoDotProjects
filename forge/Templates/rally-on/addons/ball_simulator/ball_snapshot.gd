extends RefCounted

## Fallback snapshot object mirroring OVERDARE Sandbox Master-Mono FLuaBallSnapshot
## when running without the built-in native `modules/ball_simulator` engine module.
## speed is in km/h, spin_speed is in RPM, position is in Godot world meters (m).

var snapshot_index: int = 0
var playback_time: float = 0.0
var position: Vector3 = Vector3.ZERO
var rotation: Quaternion = Quaternion.IDENTITY
var direction: Vector3 = Vector3.ZERO
var speed: float = 0.0
var hit_count: int = 0
var resting_frame_count: int = 0
var spin_axis: Vector3 = Vector3.ZERO
var spin_speed: float = 0.0


func get_cframe() -> Transform3D:
	return Transform3D(Basis(rotation), position)
