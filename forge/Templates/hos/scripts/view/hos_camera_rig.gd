class_name HosCameraRig
extends Node3D

## Authentic HotS camera geometry (core.stormmod/gamedata/cameradata.xml):
## FOV 27.8 deg, Distance 34.0, Pitch 56.0 deg.

var camera: Camera3D
var focus_xz: Vector2 = Vector2(-56.0, 0.0)
var distance: float = 34.0
var pitch_deg: float = 56.0
var fov_deg: float = 27.8
var locked_to_hero: bool = true
var pan_speed: float = 32.0
var bounds: Rect2 = Rect2(-72.0, -38.0, 144.0, 76.0)
var shake_offset: Vector3 = Vector3.ZERO


func reset_shake() -> void:
	shake_offset = Vector3.ZERO


func setup(rules: Dictionary, bg: Dictionary) -> void:
	var cam_cfg: Dictionary = rules.get("camera", {})
	fov_deg = float(cam_cfg.get("fovDeg", 27.8))
	distance = float(cam_cfg.get("distance", 34.0))
	pitch_deg = float(cam_cfg.get("pitchDeg", 56.0))
	var b: Dictionary = bg.get("bounds", {})
	var min_x := float(b.get("minX", -72.0))
	var max_x := float(b.get("maxX", 72.0))
	var min_z := float(b.get("minZ", -38.0))
	var max_z := float(b.get("maxZ", 38.0))
	bounds = Rect2(min_x, min_z, max_x - min_x, max_z - min_z)

	camera = Camera3D.new()
	camera.name = "MainCamera"
	camera.fov = fov_deg
	camera.near = float(cam_cfg.get("nearClip", 0.1))
	camera.far = float(cam_cfg.get("farClip", 600.0))
	camera.current = true
	add_child(camera)
	_apply_transform()


func update_camera(delta: float, hero_xz: Vector2) -> void:
	if locked_to_hero or Input.is_key_pressed(KEY_SPACE):
		focus_xz = focus_xz.lerp(hero_xz, clampf(delta * 10.0, 0.0, 1.0))
	else:
		var pan := Vector2.ZERO
		if Input.is_key_pressed(KEY_LEFT): pan.x -= 1.0
		if Input.is_key_pressed(KEY_RIGHT): pan.x += 1.0
		if Input.is_key_pressed(KEY_UP): pan.y -= 1.0
		if Input.is_key_pressed(KEY_DOWN): pan.y += 1.0
		if pan.length() > 0.0:
			focus_xz += pan.normalized() * pan_speed * delta
	focus_xz.x = clampf(focus_xz.x, bounds.position.x, bounds.position.x + bounds.size.x)
	focus_xz.y = clampf(focus_xz.y, bounds.position.y, bounds.position.y + bounds.size.y)
	_apply_transform()


func _apply_transform() -> void:
	if camera == null:
		return
	var pitch_rad := deg_to_rad(pitch_deg)
	var height := sin(pitch_rad) * distance
	var back := cos(pitch_rad) * distance
	var target := Vector3(focus_xz.x, 0.0, focus_xz.y)
	camera.position = target + Vector3(0.0, height, back) + shake_offset
	camera.look_at(target + shake_offset * 0.4, Vector3.UP)


func screen_to_ground_xz(screen_pos: Vector2) -> Vector2:
	if camera == null:
		return focus_xz
	var ray_origin := camera.project_ray_origin(screen_pos)
	var ray_dir := camera.project_ray_normal(screen_pos)
	if absf(ray_dir.y) < 0.0001:
		return focus_xz
	var t := -ray_origin.y / ray_dir.y
	if t < 0.0:
		return focus_xz
	var hit := ray_origin + ray_dir * t
	return Vector2(hit.x, hit.z)
