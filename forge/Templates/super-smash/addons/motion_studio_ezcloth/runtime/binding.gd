extends RefCounted

# Graphs retain all original fields. Adapted from Godot-MotionStudio-EzCloth runtime/binding.gd.
static func modifiers(graph: Dictionary) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	if not graph.get("modifiers") is Dictionary:
		return result
	for entry in graph.modifiers.values():
		if not entry is Dictionary or entry.get("type") != "EzCloth.StaticMesh":
			continue
		if entry.get("version") != 1 or not entry.get("cloth") is Dictionary:
			continue
		if entry.get("enabled", true) == true:
			result.append(entry)
	return result

static func _mid(points: PackedVector3Array, row: int, columns: int) -> Vector3:
	var sum := Vector3.ZERO
	for x in columns:
		sum += points[row * columns + x]
	return sum / columns

static func chain_rotations(rest: PackedVector3Array, points: PackedVector3Array,
		columns: int, limit_degrees: float) -> Array[Quaternion]:
	var result: Array[Quaternion] = []
	if columns < 1 or rest.size() != points.size() or rest.size() % columns or not is_finite(limit_degrees):
		return result
	@warning_ignore("integer_division")
	var rows := rest.size() / columns
	var limit := deg_to_rad(limit_degrees)
	for row in range(rows - 1):
		var lo := maxi(0, row - 1)
		var hi := mini(rows - 1, row + 2)
		var a := (_mid(rest, hi, columns) - _mid(rest, lo, columns)).normalized()
		var b := (_mid(points, hi, columns) - _mid(points, lo, columns)).normalized()
		if not a.is_finite() or not b.is_finite() or a.is_zero_approx() or b.is_zero_approx():
			result.append(Quaternion.IDENTITY)
			continue
		var axis := a.cross(b)
		var angle := atan2(axis.length(), a.dot(b))
		if axis.is_zero_approx():
			axis = a.cross(Vector3.UP if absf(a.y) < 0.9 else Vector3.RIGHT)
		result.append(Quaternion(axis.normalized(), minf(angle, limit) if limit > 0 else angle))
	return result

static func chain_poses(animated: Array[Transform3D], rest: PackedVector3Array,
		points: PackedVector3Array, columns: int, limit_degrees: float, alpha := 1.0) -> Array[Transform3D]:
	var result: Array[Transform3D] = []
	var rotations := chain_rotations(rest, points, columns, limit_degrees)
	if animated.size() != rotations.size() or not is_finite(alpha):
		return result
	var blend := clampf(alpha, 0.0, 1.0)
	for i in animated.size():
		var pose := animated[i]
		if i > 0:
			var before := (_mid(rest, i, columns) + _mid(rest, i + 1, columns)) * 0.5
			var after := (_mid(points, i, columns) + _mid(points, i + 1, columns)) * 0.5
			pose.origin = pose.origin.lerp(after + rotations[i] * (pose.origin - before), blend)
		pose.basis = Basis(Quaternion.IDENTITY.slerp(rotations[i], blend)) * pose.basis
		result.append(pose if pose.is_finite() else animated[i])
	return result
