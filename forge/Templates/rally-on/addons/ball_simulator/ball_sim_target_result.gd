extends RefCounted

## Fallback target-result object mirroring OVERDARE Sandbox Master-Mono FLuaBallSimTargetResult
## when running without the built-in native `modules/ball_simulator` engine module.
## actual_speed is in km/h, target_reached_time is in seconds.

var solved: bool = false
var actual_speed: float = 0.0
var direction: Vector3 = Vector3(0.0, 0.0, -1.0)
var target_reached_time: float = 0.0
