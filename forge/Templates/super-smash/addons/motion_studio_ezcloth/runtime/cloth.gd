extends RefCounted

# Phase P ezCloth runtime with optional native EzClothPhaseP GDExtension AND
# automatic pure-GDScript Verlet fallback (StandardLink, BendLink, StretchLink,
# DistanceLink + capsule collision) so Godot 4.7.2 headless/desktop/web all run error-free.

const LIBRARY := "res://addons/motion_studio_ezcloth/bin/ezcloth.gdextension"

var solver: RefCounted
var using_native := false
var settings: Dictionary = {}
var acceleration := Vector3(0.0, -9.8, 0.0)
var points := PackedVector3Array()
var prev_points := PackedVector3Array()
var weights := PackedFloat32Array()
var triangles := PackedInt32Array()

# Phase P link lists: each entry is [i0: int, i1: int, rest_len: float, stiffness: float]
var _standard_links: Array = []
var _bend_links: Array = []
var _stretch_links: Array = []
var _distance_limits: PackedFloat32Array = PackedFloat32Array()
var _damping := 0.08
var _substeps := 3
var _elapsed := 0.0
var _pending_reset := true

static func available() -> bool:
	if not ClassDB.class_exists("EzClothPhaseP") and FileAccess.file_exists(LIBRARY):
		GDExtensionManager.load_extension(LIBRARY)
	return ClassDB.class_exists("EzClothPhaseP")

static func grid_indices(columns: int, rows: int) -> PackedInt32Array:
	var result := PackedInt32Array()
	for y in rows - 1:
		for x in columns - 1:
			var k := y * columns + x
			result.append_array([k, k + 1, k + columns, k + 1, k + columns + 1, k + columns])
	return result

static func _vector(value: Dictionary) -> Vector3:
	return Vector3(value.get("x", 0.0), value.get("z", 0.0), value.get("y", 0.0)) * 0.01

func configure(vertices: PackedVector3Array, indices: PackedInt32Array,
		pin_weights: PackedFloat32Array, cloth: Dictionary) -> bool:
	if vertices.is_empty() or pin_weights.size() != vertices.size():
		return false
	settings = cloth.duplicate(true)
	points = vertices.duplicate()
	prev_points = vertices.duplicate()
	weights = pin_weights.duplicate()
	triangles = indices.duplicate()
	_damping = clampf(float(settings.get("damping", 0.08)), 0.0, 0.9)
	_substeps = clampi(int(settings.get("subSteps", 3)), 1, 8)
	if settings.has("gravity"):
		acceleration = _vector(settings["gravity"])
	else:
		acceleration = Vector3(0.0, -9.8, 0.0)
	if settings.has("simpleExternalForce"):
		acceleration += _vector(settings["simpleExternalForce"]) * float(settings.get("targetFramerate", 60))

	if available():
		var next: RefCounted = ClassDB.instantiate("EzClothPhaseP")
		if next.configure(vertices, indices, pin_weights, cloth):
			solver = next
			using_native = true
			_elapsed = 0.0
			_pending_reset = true
			return true

	# Pure-GDScript Phase P link construction
	using_native = false
	solver = null
	_standard_links.clear()
	_bend_links.clear()
	_stretch_links.clear()
	_distance_limits.resize(vertices.size())

	var seen := {}
	var cols := int(settings.get("railWidth", 0))
	var rows := vertices.size() / cols if cols > 0 and vertices.size() % cols == 0 else 0
	var max_dist := float(settings.get("maxDistanceLimit", 0.35))
	var stiff_std := clampf(float(settings.get("standardStiffness", 0.85)), 0.05, 1.0)
	var stiff_bend := clampf(float(settings.get("bendStiffness", 0.35)), 0.0, 1.0)
	var stiff_stretch := clampf(float(settings.get("stretchStiffness", 0.72)), 0.0, 1.0)

	if cols >= 2 and rows >= 2:
		for y in rows:
			for x in cols:
				var k := y * cols + x
				_distance_limits[k] = max_dist * float(y) / maxf(1.0, float(rows - 1))
				if x + 1 < cols:
					_add_link(_standard_links, seen, k, k + 1, vertices, stiff_std)
				if y + 1 < rows:
					_add_link(_standard_links, seen, k, k + cols, vertices, stiff_std)
				if x + 1 < cols and y + 1 < rows:
					_add_link(_standard_links, seen, k, k + cols + 1, vertices, stiff_std * 0.65)
					_add_link(_standard_links, seen, k + 1, k + cols, vertices, stiff_std * 0.65)
				if y + 2 < rows:
					_add_link(_bend_links, {}, k, k + cols * 2, vertices, stiff_bend)
				if x + 2 < cols:
					_add_link(_bend_links, {}, k, k + 2, vertices, stiff_bend)
				if y + 1 < rows:
					_stretch_links.append([k, k + cols, vertices[k].distance_to(vertices[k + cols]), stiff_stretch])
	else:
		for i in range(0, indices.size() - 2, 3):
			var a := indices[i]
			var b := indices[i + 1]
			var c := indices[i + 2]
			_add_link(_standard_links, seen, a, b, vertices, stiff_std)
			_add_link(_standard_links, seen, b, c, vertices, stiff_std)
			_add_link(_standard_links, seen, c, a, vertices, stiff_std)
		for i in vertices.size():
			_distance_limits[i] = max_dist

	_elapsed = 0.0
	_pending_reset = true
	return true

func update_settings(cloth: Dictionary) -> bool:
	if using_native:
		if not solver or not solver.has_method("update_settings"):
			return false
		if not solver.update_settings(cloth):
			return false
	settings = cloth.duplicate(true)
	_damping = clampf(float(settings.get("damping", 0.08)), 0.0, 0.9)
	_substeps = clampi(int(settings.get("subSteps", 3)), 1, 8)
	if settings.has("gravity"):
		acceleration = _vector(settings["gravity"])
	else:
		acceleration = Vector3(0.0, -9.8, 0.0)
	if settings.has("simpleExternalForce"):
		acceleration += _vector(settings["simpleExternalForce"]) * float(settings.get("targetFramerate", 60))
	return true

static func _add_link(out: Array, seen: Dictionary, a: int, b: int, verts: PackedVector3Array, stiff: float) -> void:
	var lo := mini(a, b)
	var hi := maxi(a, b)
	var key := lo * 65536 + hi
	if seen.has(key):
		return
	seen[key] = true
	out.append([lo, hi, verts[lo].distance_to(verts[hi]), stiff])

# Inputs are world-space metres. Each capsule entry is [a: Vector3, b: Vector3, ra: float, rb: float].
func step(targets: PackedVector3Array, frame: Transform3D, shapes: Array, dt: float, reset: bool, wind := Vector3.ZERO) -> bool:
	if targets.size() != points.size() or not is_finite(dt) or dt < 0.0:
		return false
	if using_native and solver != null:
		var caps := PackedVector4Array()
		for shape in shapes:
			var a: Vector3 = shape[0]
			var b: Vector3 = shape[1]
			caps.append(Vector4(a.x, a.y, a.z, float(shape[2])))
			caps.append(Vector4(b.x, b.y, b.z, float(shape[3])))
		var next: PackedVector3Array = solver.advance(targets, caps, frame, acceleration + wind, dt, reset or _pending_reset)
		if not next.is_empty():
			points = next
			_pending_reset = false
			return true

	# Pure-GDScript Phase P Verlet + Link solver
	if reset or _pending_reset or dt == 0.0:
		points = targets.duplicate()
		prev_points = targets.duplicate()
		_pending_reset = false
		_elapsed = 0.0
		return true

	var tick := 1.0 / clampf(float(settings.get("targetFramerate", 60.0)), 1.0, 240.0)
	_elapsed = minf(_elapsed + dt, tick * 4.0)
	var steps_dt := minf(dt, tick * 2.0) / float(_substeps)
	var accel := acceleration + wind
	var damp_keep := 1.0 - _damping
	var n := points.size()

	for _s in _substeps:
		# 1. Verlet integration
		for i in n:
			var w := weights[i]
			if w <= 0.001:
				points[i] = targets[i]
				prev_points[i] = targets[i]
			else:
				var p := points[i]
				var vel := (p - prev_points[i]) * damp_keep
				prev_points[i] = p
				var np := p + vel + accel * (steps_dt * steps_dt)
				# Gentle animation pull proportional to (1 - w)
				points[i] = np.lerp(targets[i], clampf((1.0 - w) * 0.25, 0.0, 0.5))

		# 2. StandardLink & BendLink constraints
		_solve_links(_standard_links)
		_solve_links(_bend_links)

		# 3. StretchLink (prevent over-elongation > 1.15x rest)
		for link in _stretch_links:
			var ia: int = link[0]
			var ib: int = link[1]
			var rest_l: float = link[2] * 1.15
			var diff := points[ib] - points[ia]
			var d := diff.length()
			if d > rest_l and d > 0.0001:
				var wa := weights[ia]
				var wb := weights[ib]
				var wsum := wa + wb
				if wsum > 0.0001:
					var corr := diff * ((d - rest_l) / d) * float(link[3])
					points[ia] += corr * (wa / wsum)
					points[ib] -= corr * (wb / wsum)

		# 4. DistanceLink clamp relative to animated target + capsule collision push-out
		for i in n:
			if weights[i] <= 0.001:
				continue
			var delta := points[i] - targets[i]
			var lim := _distance_limits[i]
			if lim > 0.0 and delta.length_squared() > lim * lim:
				points[i] = targets[i] + delta.normalized() * lim
			for shape in shapes:
				var a: Vector3 = shape[0]
				var b: Vector3 = shape[1]
				var ra: float = float(shape[2])
				var rb: float = float(shape[3])
				var ab := b - a
				var ab_len2 := ab.length_squared()
				var t := clampf((points[i] - a).dot(ab) / ab_len2, 0.0, 1.0) if ab_len2 > 1e-6 else 0.0
				var closest := a + ab * t
				var rad := lerpf(ra, rb, t)
				var push := points[i] - closest
				var pdist := push.length()
				if pdist < rad and pdist > 0.0001:
					points[i] = closest + (push / pdist) * rad

	_elapsed = 0.0
	return true

func _solve_links(links: Array) -> void:
	for link in links:
		var ia: int = link[0]
		var ib: int = link[1]
		var rest_l: float = link[2]
		var stiff: float = link[3]
		var wa := weights[ia]
		var wb := weights[ib]
		var wsum := wa + wb
		if wsum <= 0.0001:
			continue
		var diff := points[ib] - points[ia]
		var d := diff.length()
		if d <= 0.0001:
			continue
		var corr := diff * ((d - rest_l) / d) * stiff
		points[ia] += corr * (wa / wsum)
		points[ib] -= corr * (wb / wsum)
