extends Camera3D

# Dynamic 2.5D Smash framing camera with smooth zoom/pan and impact shake.
var shake_amount := 0.0
var _target_pos := Vector3(0.0, 2.2, 13.5)
var _rng := RandomNumberGenerator.new()

func _ready() -> void:
	fov = 42.0
	current = true
	position = _target_pos
	rotation_degrees = Vector3(-6.0, 0.0, 0.0)

func add_shake(amount: float) -> void:
	shake_amount = minf(1.2, shake_amount + amount)

func update_frame(fighters: Array[Dictionary], mode: String, dt: float) -> void:
	var min_x := INF
	var max_x := -INF
	var min_y := INF
	var max_y := -INF
	var alive_count := 0
	for f in fighters:
		if not bool(f.alive):
			continue
		var p: Vector2 = f.pos
		min_x = minf(min_x, p.x)
		max_x = maxf(max_x, p.x)
		min_y = minf(min_y, p.y)
		max_y = maxf(max_y, p.y + 1.8)
		alive_count += 1

	if alive_count == 0:
		min_x = -4.0; max_x = 4.0; min_y = 0.0; max_y = 2.4

	var cx := (min_x + max_x) * 0.5
	var cy := maxf(1.65, (min_y + max_y) * 0.5 + 0.35)
	var span := maxf(max_x - min_x + 4.5, (max_y - min_y) * 1.9 + 3.0)
	var z := clampf(span * 1.05, 8.2 if mode == "nm_lab" else 10.5, 22.0)
	if mode == "nm_lab":
		z = 6.4
		cy = 1.15

	_target_pos = Vector3(clampf(cx, -8.5, 8.5), clampf(cy, 1.0, 5.8), z)
	position = position.lerp(_target_pos, clampf(dt * 6.5, 0.0, 1.0))

	var look_target := Vector3(position.x, position.y - 0.55, 0.0)
	if shake_amount > 0.001:
		var ox := _rng.randf_range(-1.0, 1.0) * shake_amount * 0.28
		var oy := _rng.randf_range(-1.0, 1.0) * shake_amount * 0.28
		position += Vector3(ox, oy, 0.0)
		shake_amount = maxf(0.0, shake_amount - dt * 3.8)
	look_at(look_target, Vector3.UP)
