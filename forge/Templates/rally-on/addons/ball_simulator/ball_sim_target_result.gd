class_name BallSimTargetResult
extends RefCounted

## Mirrors OVERDARE Sandbox Master-Mono FLuaBallSimTargetResult.
## actual_speed is in km/h, target_reached_time is in seconds.

var solved: bool = false
var actual_speed: float = 0.0
var direction: Vector3 = Vector3(0.0, 0.0, -1.0)
var target_reached_time: float = 0.0
