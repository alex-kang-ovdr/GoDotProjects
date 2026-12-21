extends RefCounted

# Damped spring bone chain with segment length preservation, cone angle limits,
# external wind/acceleration, and sphere colliders.
# Adapted from Godot-MotionStudio addons/motion_studio_kawaii/runtime/bone_chain.gd.
var points := PackedVector3Array()
var previous := PackedVector3Array()
var count: int = 6
var segment_length: float = 0.085
var damping := 0.14
var stiffness := 0.10
var angle_limit := deg_to_rad(48.0)
var gravity := Vector3(0.0, -9.81, 0.0)
var rest_dir := Vector3.DOWN

func configure(seg_count: int, seg_len: float, damp := 0.14, stiff := 0.10, limit_deg := 48.0, dir := Vector3.DOWN) -> void:
	count = maxi(2, seg_count)
	segment_length = maxf(0.01, seg_len)
	damping = clampf(damp, 0.0, 0.95)
	stiffness = clampf(stiff, 0.0, 1.0)
	angle_limit = deg_to_rad(clampf(limit_deg, 5.0, 160.0))
	rest_dir = dir.normalized() if not dir.is_zero_approx() else Vector3.DOWN

func preview(pose: Dictionary, _height: float, dt: float, restart: bool, bone: Callable, _mesh: ImmediateMesh) -> String:
	var anchor: Vector3 = pose.Head + Vector3(0.08, 0.14, -0.08)
	if restart:
		reset(anchor)
	step(anchor, dt)
	for i in range(1, points.size()):
		bone.call(points[i - 1], points[i], 0.019, Color("ffbd67"))
	return ""

func reset(anchor: Vector3, dir_override := Vector3.ZERO) -> void:
	var d := dir_override.normalized() if not dir_override.is_zero_approx() else rest_dir
	points.clear()
	for i in count:
		points.append(anchor + d * segment_length * i)
	previous = points.duplicate()

func step(anchor: Vector3, dt: float, external_accel := Vector3.ZERO, colliders: Array = [], dir_override := Vector3.ZERO) -> void:
	if points.size() != count or points[0].distance_to(anchor) > 1.2:
		reset(anchor, dir_override)
	var d := dir_override.normalized() if not dir_override.is_zero_approx() else rest_dir
	var safe_dt := clampf(dt, 0.001, 0.05)
	points[0] = anchor
	previous[0] = anchor
	for i in range(1, points.size()):
		var p := points[i]
		var vel := (p - previous[i]) * (1.0 - damping)
		var target := p + vel + (gravity + external_accel) * safe_dt * safe_dt
		previous[i] = p
		var raw_dir := target - points[i - 1]
		if raw_dir.length_squared() < 1e-8:
			raw_dir = d
		var dir := raw_dir.normalized().lerp(d, stiffness).normalized()
		if dir.is_zero_approx():
			dir = d
		var angle := d.angle_to(dir)
		if angle > angle_limit and angle > 0.0001:
			dir = d.slerp(dir, angle_limit / angle).normalized()
		var candidate := points[i - 1] + dir * segment_length
		# Sphere collider push-out: each entry is [center: Vector3, radius: float].
		for col in colliders:
			if col is Array and col.size() >= 2:
				var c: Vector3 = col[0]
				var r: float = float(col[1])
				var diff := candidate - c
				var dist := diff.length()
				if dist < r and dist > 0.0001:
					candidate = c + (diff / dist) * r
					var re_dir := candidate - points[i - 1]
					if re_dir.length_squared() > 1e-8:
						candidate = points[i - 1] + re_dir.normalized() * segment_length
		points[i] = candidate
